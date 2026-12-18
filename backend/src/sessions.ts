import {
  BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Put, Query,
} from '@nestjs/common';
import { InjectModel, ParseObjectIdPipe } from '@nestjs/mongoose';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsMongoId, IsString, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { Model, Types } from 'mongoose';
import { Batch, Session, STATUSES, Student } from './schemas.js';
import type { Status } from './schemas.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

class RangeDto {
  @Matches(DATE) from: string;
  @Matches(DATE) to: string;
}

class SessionDto {
  @IsMongoId({ message: 'Choose a batch' }) batch: string;
  @Matches(DATE, { message: 'Choose a date' }) date: string;
  @Matches(/^(\d{2}:\d{2})?$/, { message: 'Time is not valid' }) time: string;
  @IsString() @MaxLength(200) topic: string;
}

class RepeatDto extends SessionDto {
  @Matches(DATE, { message: 'Choose the last date' }) until: string;
  /** 0 is Sunday. */
  @IsArray() @ArrayMinSize(1, { message: 'Choose at least one weekday' }) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  days: number[];
}

class RecordDto {
  @IsMongoId() student: string;
  @IsIn(STATUSES) status: Status;
}

class AttendanceDto {
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => RecordDto) records: RecordDto[];
}

@Controller('sessions')
export class SessionsController {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(Student.name) private readonly students: Model<Student>,
    @InjectModel(Batch.name) private readonly batches: Model<Batch>,
  ) {}

  @Get()
  async list(@Query() range: RangeDto) {
    const sessions = await this.sessions.find({ date: { $gte: range.from, $lte: range.to } })
      .sort({ date: -1, time: -1 }).populate('batch', 'name classLevel').lean();
    return sessions.map(({ attendance, ...s }) => ({
      ...s,
      marked: attendance.length,
      absent: attendance.filter((r) => r.status === 'absent').length,
    }));
  }

  @Get(':id')
  async view(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const session = await this.sessions.findById(id).lean();
    if (!session) throw new NotFoundException('Session not found');
    const [batch, students] = await Promise.all([
      this.batches.findById(session.batch).lean(),
      // Students who have since moved batch stay on the registers they were marked in.
      this.students.find({ $or: [{ batch: session.batch }, { _id: { $in: session.attendance.map((r) => r.student) } }] })
        .sort({ code: 1 }).lean(),
    ]);
    return { ...session, batch, students };
  }

  @Post()
  async create(@Body() dto: SessionDto) {
    return this.sessions.create({ ...dto, batch: await this.batchId(dto) });
  }

  /** A class routine: the same weekdays every week. Days that already have this class are left alone. */
  @Post('repeat')
  async repeat(@Body() { until, days, ...dto }: RepeatDto) {
    const batch = await this.batchId(dto);
    const dates: string[] = [];
    const end = Date.parse(until);
    const length = (end - Date.parse(dto.date)) / 86_400_000;
    if (!(length >= 0 && length <= 366)) throw new BadRequestException('The last date must be after the first date, within one year');
    for (let t = Date.parse(dto.date); t <= end; t += 86_400_000) {
      if (days.includes(new Date(t).getUTCDay())) dates.push(new Date(t).toISOString().slice(0, 10));
    }
    const existing = new Set(await this.sessions.distinct('date', { batch, time: dto.time, date: { $in: dates } }));
    const added = dates.filter((d) => !existing.has(d));
    await this.sessions.insertMany(added.map((date) => ({ ...dto, batch, date })));
    return { added: added.length, skipped: existing.size };
  }

  @Put(':id')
  async update(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: SessionDto) {
    const session = await this.sessions.findByIdAndUpdate(
      id, { ...dto, batch: await this.batchId(dto) }, { returnDocument: 'after' },
    );
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }

  @Put(':id/attendance')
  async attendance(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: AttendanceDto) {
    const attendance = dto.records.map((r) => ({ student: new Types.ObjectId(r.student), status: r.status }));
    const session = await this.sessions.findByIdAndUpdate(id, { attendance });
    if (!session) throw new NotFoundException('Session not found');
    return { ok: true };
  }

  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    await this.sessions.deleteOne({ _id: id });
    return { ok: true };
  }

  private async batchId(dto: SessionDto) {
    if (!(await this.batches.exists({ _id: dto.batch }))) throw new BadRequestException('That batch no longer exists');
    return new Types.ObjectId(dto.batch);
  }
}
