import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, NotFoundException, Param, Post, Put,
} from '@nestjs/common';
import { InjectModel, ParseObjectIdPipe } from '@nestjs/mongoose';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsMongoId, IsNotEmpty, IsString, Matches, MaxLength, ValidateIf, ValidateNested,
} from 'class-validator';
import { Model, Types } from 'mongoose';
import { hashPin, limitedLogin, newPin, validAdminPassword } from './auth.js';
import { encryptPin, pinExportEnabled, readPin } from './pin-export.js';
import { ExamsService } from './exams.service.js';
import { Attempt, Batch, Exam, Session, Student } from './schemas.js';
import { totalMarks } from './grading.js';
import { bdDay, normalizePhone } from './text.js';

const PHONE_HELP = 'is not valid. Use 01XXXXXXXXX, or +country code for a number abroad';

class StudentDto {
  @IsString() @IsNotEmpty({ message: 'Enter the student name' }) @MaxLength(100) name: string;

  @Transform(({ value }) => (value ? normalizePhone(value) || 'invalid' : ''))
  @ValidateIf((o: StudentDto) => o.phone !== '')
  @Matches(/^\d+$/, { message: `Student phone ${PHONE_HELP}` })
  phone: string;

  @IsString() @MaxLength(100) guardianName: string;

  @Transform(({ value }) => normalizePhone(value))
  @Matches(/^\d+$/, { message: `Guardian phone ${PHONE_HELP}` })
  guardianPhone: string;

  @IsMongoId({ message: 'Choose a batch' }) batch: string;
}

/** Plain text on purpose: bulkCreate checks the rows itself, so it can say which ones are wrong. */
class RowDto {
  @IsString() @MaxLength(300) name: string;
  @IsString() @MaxLength(300) guardianPhone: string;
  @IsString() @MaxLength(300) guardianName: string;
  @IsString() @MaxLength(300) phone: string;
}

class PinExportDto {
  @IsString() @MaxLength(200) password: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @IsMongoId({ each: true }) ids: string[];
}

class BulkDto {
  @IsMongoId({ message: 'Choose a batch' }) batch: string;
  @IsArray() @ArrayMinSize(1, { message: 'Add at least one student' }) @ArrayMaxSize(200, { message: 'Add at most 200 students at a time' })
  @ValidateNested({ each: true }) @Type(() => RowDto) students: RowDto[];
}

@Controller('students')
export class StudentsController {
  constructor(
    @InjectModel(Student.name) private readonly students: Model<Student>,
    @InjectModel(Batch.name) private readonly batches: Model<Batch>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(Attempt.name) private readonly attempts: Model<Attempt>,
    private readonly examsService: ExamsService,
  ) {}

  @Get()
  async list() {
    const [students, classes] = await Promise.all([
      this.students.find().sort({ code: 1 }).populate('batch', 'name classLevel').lean(),
      this.sessions.aggregate<{ _id: Types.ObjectId; marked: number; attended: number }>([
        { $unwind: '$attendance' },
        { $group: { _id: '$attendance.student', marked: { $sum: 1 }, attended: { $sum: { $cond: [{ $eq: ['$attendance.status', 'absent'] }, 0, 1] } } } },
      ]),
    ]);
    const byStudent = new Map(classes.map((c) => [String(c._id), c]));
    return students.map((s) => ({
      ...s, marked: byStudent.get(String(s._id))?.marked ?? 0, attended: byStudent.get(String(s._id))?.attended ?? 0,
    }));
  }

  /** Students who missed their last two or more classes, longest absence first. Looks back 60 days. */
  @Get('follow-up')
  async followUp() {
    const sessions = await this.sessions.find({ date: { $gte: bdDay(-60) }, 'attendance.0': { $exists: true } })
      .sort({ date: -1, time: -1 }).select('attendance').lean();
    const missed = new Map<string, number>();
    const ended = new Set<string>();
    for (const { attendance } of sessions) {
      for (const { student, status } of attendance) {
        const id = String(student);
        if (status !== 'absent') ended.add(id);
        else if (!ended.has(id)) missed.set(id, (missed.get(id) ?? 0) + 1);
      }
    }
    const ids = [...missed].filter(([, n]) => n >= 2).map(([id]) => id);
    const students = await this.students.find({ _id: { $in: ids } }).populate('batch', 'name classLevel').lean();
    return students.map((s) => ({ ...s, missed: missed.get(String(s._id))! })).sort((a, b) => b.missed - a.missed);
  }

  @Get(':id')
  async view(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const student = await this.students.findById(id).populate('batch', 'name classLevel').lean();
    if (!student) throw new NotFoundException('Student not found');
    await this.examsService.closeExpired();
    const [sessions, attempts] = await Promise.all([
      this.sessions.find({ 'attendance.student': id }).sort({ date: -1, time: -1 }).lean(),
      this.attempts.find({ student: id, submittedAt: { $ne: null } }).sort({ submittedAt: -1 })
        .populate<{ exam: Exam & { _id: Types.ObjectId } }>('exam', 'title questions shortLimit writtenLimit').lean(),
    ]);
    return {
      student,
      attendance: sessions.map((s) => ({
        _id: s._id, date: s.date, topic: s.topic,
        status: s.attendance.find((r) => r.student.equals(id))!.status,
      })),
      exams: attempts.map((a) => ({
        _id: a._id, examId: a.exam._id, title: a.exam.title, submittedAt: a.submittedAt,
        score: a.score, total: totalMarks(a.exam), graded: a.graded,
      })),
    };
  }

  @Post()
  async create(@Body() dto: StudentDto) {
    await this.checkBatch(dto.batch);
    return (await this.add(dto.batch, [dto]))[0];
  }

  /** Adds a whole class at once, or nobody: one bad row stops all of them, so a fixed list can be sent again. */
  @Post('bulk')
  async bulkCreate(@Body() dto: BulkDto) {
    await this.checkBatch(dto.batch);
    const same = (s: { name: string; guardianPhone: string }) => `${s.name.toLowerCase()}|${s.guardianPhone}`;
    const known = new Set((await this.students.find({ batch: new Types.ObjectId(dto.batch) }).lean()).map(same));
    const problems: string[] = [];
    const rows = dto.students.map((r, i) => {
      const row = {
        name: r.name.trim(), guardianName: r.guardianName.trim(), guardianPhone: normalizePhone(r.guardianPhone),
        phone: r.phone.trim() && (normalizePhone(r.phone) || 'invalid'),
      };
      const problem = !row.name || row.name.length > 100 ? 'name is missing or too long'
        : row.guardianName.length > 100 ? 'guardian name is too long'
        : !row.guardianPhone ? 'guardian phone is not valid'
        : row.phone === 'invalid' ? 'student phone is not valid'
        : known.has(same(row)) ? 'is already in this batch' : '';
      if (problem) problems.push(`row ${i + 1}${row.name && ` (${row.name.slice(0, 40)})`} ${problem}`);
      known.add(same(row));
      return row;
    });
    if (problems.length) {
      const more = problems.length > 5 ? `, and ${problems.length - 5} more` : '';
      throw new BadRequestException(`Nobody was added yet. Fix these first: ${problems.slice(0, 5).join(', ')}${more}.`);
    }
    return this.add(dto.batch, rows);
  }

  @Put(':id')
  async update(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: StudentDto) {
    await this.checkBatch(dto.batch);
    const student = await this.students.findByIdAndUpdate(
      id, { ...dto, batch: new Types.ObjectId(dto.batch) }, { returnDocument: 'after' },
    );
    if (!student) throw new NotFoundException('Student not found');
    return student;
  }

  @Post('export-pins')
  @Header('Cache-Control', 'private, no-store')
  async exportPins(@Body() dto: PinExportDto) {
    const ok = await limitedLogin('pin-export', 'Too many tries. Wait 5 minutes and try again.',
      async () => validAdminPassword(dto.password));
    if (!ok) throw new ForbiddenException('Incorrect admin password.');
    if (!pinExportEnabled) throw new BadRequestException('Set PIN_EXPORT_KEY on the backend to a separate 64-character hex key, then restart it.');
    const students = await this.students.find({ _id: { $in: dto.ids } }).select('_id pinHash encryptedPin').lean();
    return Object.fromEntries(students.map(s => [String(s._id), readPin(s.encryptedPin, s.pinHash)]));
  }

  @Post(':id/pin')
  async resetPin(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const pin = newPin();
    const pinHash = await hashPin(pin);
    const student = await this.students.findByIdAndUpdate(id, { pinHash, encryptedPin: encryptPin(pin, pinHash) }).lean();
    if (!student) throw new NotFoundException('Student not found');
    return { _id: student._id, name: student.name, code: student.code, guardianPhone: student.guardianPhone, pin };
  }

  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    await this.attempts.deleteMany({ student: id });
    await this.sessions.updateMany({ 'attendance.student': id }, { $pull: { attendance: { student: id } } });
    await this.students.deleteOne({ _id: id });
    return { ok: true };
  }

  private async add(batch: string, rows: Pick<Student, 'name' | 'phone' | 'guardianName' | 'guardianPhone'>[]) {
    const last = await this.students.findOne().sort({ code: -1 }).select('code').lean();
    const pins = rows.map(() => newPin());
    const hashes = await Promise.all(pins.map(hashPin));
    const created = await this.students.insertMany(rows.map(({ name, phone, guardianName, guardianPhone }, i) => ({
      name, phone, guardianName, guardianPhone,
      batch: new Types.ObjectId(batch), code: (last?.code ?? 1000) + 1 + i, pinHash: hashes[i],
      encryptedPin: encryptPin(pins[i], hashes[i]),
    })));
    return created.map((s, i) => ({ _id: s._id, name: s.name, code: s.code, guardianPhone: s.guardianPhone, pin: pins[i] }));
  }

  private async checkBatch(id: string) {
    if (!(await this.batches.exists({ _id: id }))) throw new BadRequestException('That batch no longer exists');
  }
}
