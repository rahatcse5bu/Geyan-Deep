import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { InjectModel, ParseObjectIdPipe } from '@nestjs/mongoose';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsNotEmpty, IsObject, IsString, Matches,
  Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { Model, Types } from 'mongoose';
import { Batch, Exam, Session, Student } from './schemas.js';

const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

class ScheduleDto {
  // Same weekday numbers as recurring sessions (Sunday = 0).
  @IsArray() @ArrayMinSize(1, { message: 'Select at least one class day' }) @ArrayMaxSize(7) @ArrayUnique()
  @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days: number[];
  @Matches(CLOCK, { message: 'Enter a valid start time' }) startTime: string;
  @Matches(CLOCK, { message: 'Enter a valid end time' }) endTime: string;
}

class BatchDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsInt() @Min(1) @Max(12) classLevel?: number;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsNotEmpty({ message: 'Enter a batch name' }) @MaxLength(100) name: string;
  @IsObject({ message: 'Choose class days and a time range' })
  @ValidateNested() @Type(() => ScheduleDto) schedule: ScheduleDto;
}

function checkTimes({ startTime, endTime }: ScheduleDto) {
  if (endTime <= startTime) throw new BadRequestException('End time must be later than start time');
}

@Controller('batches')
export class BatchesController {
  constructor(
    @InjectModel(Batch.name) private readonly batches: Model<Batch>,
    @InjectModel(Student.name) private readonly students: Model<Student>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(Exam.name) private readonly exams: Model<Exam>,
  ) {}

  @Get()
  async list() {
    const [batches, counts, classes] = await Promise.all([
      this.batches.find().sort({ classLevel: 1, name: 1 }).lean(),
      this.students.aggregate<{ _id: Types.ObjectId; n: number }>([{ $group: { _id: '$batch', n: { $sum: 1 } } }]),
      this.sessions.aggregate<{ _id: Types.ObjectId; marked: number; attended: number }>([
        { $unwind: '$attendance' },
        { $group: { _id: '$batch', marked: { $sum: 1 }, attended: { $sum: { $cond: [{ $eq: ['$attendance.status', 'absent'] }, 0, 1] } } } },
      ]),
    ]);
    const byBatch = new Map(counts.map((c) => [String(c._id), c.n]));
    const attendance = new Map(classes.map((c) => [String(c._id), c]));
    return batches.map((b) => ({
      ...b,
      studentCount: byBatch.get(String(b._id)) ?? 0,
      marked: attendance.get(String(b._id))?.marked ?? 0,
      attended: attendance.get(String(b._id))?.attended ?? 0,
    }));
  }

  @Post()
  create(@Body() dto: BatchDto) {
    checkTimes(dto.schedule);
    return this.batches.create(dto);
  }

  @Put(':id')
  async update(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: BatchDto) {
    checkTimes(dto.schedule);
    const batch = await this.batches.findByIdAndUpdate(id, { $set: dto }, { returnDocument: 'after' });
    if (!batch) throw new NotFoundException('Batch not found');
    return batch;
  }

  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const [students, sessions, exams] = await Promise.all([
      this.students.countDocuments({ batch: id }),
      this.sessions.countDocuments({ batch: id }),
      this.exams.countDocuments({ batches: id }),
    ]);
    if (students || sessions || exams) {
      throw new ConflictException(
        `This batch still has ${students} students, ${sessions} sessions and ${exams} exams. Move or delete them first.`,
      );
    }
    await this.batches.deleteOne({ _id: id });
    return { ok: true };
  }
}
