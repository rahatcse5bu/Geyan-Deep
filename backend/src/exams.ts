import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, Post, Put,
} from '@nestjs/common';
import { InjectModel, ParseObjectIdPipe } from '@nestjs/mongoose';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDate, IsIn, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional,
  IsString, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { Model, Types } from 'mongoose';
import { ExamsService } from './exams.service.js';
import { grade, totalMarks } from './grading.js';
import { Attempt, Batch, Exam, Question, QUESTION_TYPES, type QuestionType, Student } from './schemas.js';
import { asciiDigits } from './text.js';

class QuestionDto {
  @IsOptional() @IsMongoId() _id?: string;
  @IsIn(QUESTION_TYPES) type: QuestionType;
  @IsString() @IsNotEmpty({ message: 'Every question needs its text' }) @MaxLength(5000) text: string;
  @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @IsNotEmpty({ each: true, message: 'Fill in every option' })
  @MaxLength(1000, { each: true }) options: string[];
  @IsOptional() @IsInt() correct: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(500, { each: true }) accepted?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(1000, { each: true }) prompts?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsInt({ each: true }) matchKey?: number[];
  @IsOptional() @IsString() @MaxLength(100) markSplit?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.25) @Max(1000) marks: number;
}

class ExamDto {
  @IsString() @IsNotEmpty({ message: 'Enter an exam title' }) @MaxLength(200) title: string;
  @IsString() @MaxLength(5000) instructions: string;
  @IsArray() @ArrayMaxSize(200) @IsMongoId({ each: true }) batches: string[];
  @IsBoolean() openLink: boolean;
  @Type(() => Date) @IsDate({ message: 'Choose when the exam opens' }) startsAt: Date;
  @Type(() => Date) @IsDate({ message: 'Choose when the exam closes' }) endsAt: Date;
  @IsInt({ message: 'Enter the time limit in whole minutes' }) @Min(1) @Max(600) durationMinutes: number;
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter the marks cut for a wrong answer, or 0' }) @Min(0) @Max(100) negativeMarks: number;
  @IsBoolean() shuffle: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(300) shortLimit?: number;
  @IsOptional() @IsInt() @Min(0) @Max(300) writtenLimit?: number;
  @IsArray() @ArrayMinSize(1, { message: 'Add at least one question' }) @ArrayMaxSize(300)
  @ValidateNested({ each: true }) @Type(() => QuestionDto) questions: QuestionDto[];
}

class MarkDto {
  @IsMongoId() question: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) marks: number;
}

class MarksDto {
  @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => MarkDto) marks: MarkDto[];
}

const shape = ({ questions, shortLimit, writtenLimit }: Pick<Exam, 'questions' | 'shortLimit' | 'writtenLimit'>) =>
  JSON.stringify([shortLimit || 0, writtenLimit || 0, questions.map((q) =>
    [String(q._id), q.type, q.options.length, q.prompts?.length, q.marks])]);

function cleanQuestion(q: QuestionDto, i: number): Question {
  const invalid = (message: string): never => { throw new BadRequestException(`Question ${i + 1} · ${message}`); };
  if (!q.text.trim()) invalid('Enter the question text');
  const base: Question = {
    _id: new Types.ObjectId(q._id), type: q.type, text: q.text.trim(), marks: q.marks, correct: null, options: [],
  };
  if (q.type === 'short' || q.type === 'written') {
    if (q.markSplit?.trim()) {
      const parts = asciiDigits(q.markSplit).split('+').map(Number);
      if (parts.length < 2 || parts.some((n) => !Number.isFinite(n) || n <= 0) ||
          Math.abs(parts.reduce((a, b) => a + b, 0) - q.marks) > 0.00001) invalid('Part marks must add up to the question marks');
      base.markSplit = parts.join(' + ');
    }
    return base;
  }
  if (q.type === 'blank') {
    const accepted = q.accepted?.map((s) => s.trim()).filter(Boolean);
    if (!accepted?.length) invalid('Enter at least one accepted answer');
    return { ...base, accepted };
  }
  const options = q.type === 'truefalse' ? ['শুদ্ধ', 'অশুদ্ধ'] : q.options.map((s) => s.trim());
  if (options.length < 2 || options.some((s) => !s)) invalid('Fill in at least two choices');
  if (q.type === 'matching') {
    const prompts = (q.prompts ?? []).map((s) => s.trim());
    const matchKey = q.matchKey ?? [];
    if (prompts.length < 2 || prompts.some((s) => !s)) invalid('Fill in at least two left-side prompts');
    if (new Set(options).size !== options.length) invalid('Use different right-side choices');
    if (matchKey.length !== prompts.length || new Set(matchKey).size !== prompts.length ||
        matchKey.some((n) => n < 0 || n >= options.length)) invalid('Choose a different match for every prompt');
    return { ...base, options, prompts, matchKey };
  }
  if (options.length > 8 || q.correct == null || q.correct < 0 || q.correct >= options.length) invalid('Choose the correct option');
  return { ...base, options, correct: q.correct };
}

@Controller()
export class ExamsController {
  constructor(
    @InjectModel(Exam.name) private readonly exams: Model<Exam>,
    @InjectModel(Attempt.name) private readonly attempts: Model<Attempt>,
    @InjectModel(Student.name) private readonly students: Model<Student>,
    @InjectModel(Batch.name) private readonly batches: Model<Batch>,
    private readonly service: ExamsService,
  ) {}

  @Get('exams')
  async list() {
    await this.service.closeExpired();
    const [exams, counts] = await Promise.all([
      this.exams.find().sort({ startsAt: -1 }).populate('batches', 'name classLevel').lean(),
      this.attempts.aggregate<{ _id: Types.ObjectId; submitted: number; toMark: number }>([
        { $match: { submittedAt: { $ne: null } } },
        { $group: { _id: '$exam', submitted: { $sum: 1 }, toMark: { $sum: { $cond: ['$graded', 0, 1] } } } },
      ]),
    ]);
    const byExam = new Map(counts.map((c) => [String(c._id), c]));
    return exams.map(({ questions, ...e }) => ({
      ...e,
      questionCount: questions.length,
      total: totalMarks({ questions, ...e }),
      submitted: byExam.get(String(e._id))?.submitted ?? 0,
      toMark: byExam.get(String(e._id))?.toMark ?? 0,
    }));
  }

  @Get('exams/:id')
  async view(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    const exam = await this.find(id);
    return { ...exam, started: !!(await this.attempts.exists({ exam: id })) };
  }

  @Post('exams')
  async create(@Body() dto: ExamDto) {
    return this.exams.create(await this.clean(dto));
  }

  @Put('exams/:id')
  async update(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: ExamDto) {
    const current = await this.find(id);
    const next = await this.clean(dto);
    const attempts = await this.attempts.find({ exam: id }).lean();
    if (attempts.length && shape(current) !== shape(next)) {
      throw new ConflictException(
        'Students have already started this exam. You can fix wording and correct answers, but not add, remove, reorder or re-mark questions.',
      );
    }
    const saved = await this.exams.findByIdAndUpdate(id, next, { returnDocument: 'after' }).lean();
    if (!saved) throw new NotFoundException('Exam not found');
    // A corrected answer key has to reach the students who already submitted.
    for (const a of attempts.filter((a) => a.submittedAt)) {
      await this.attempts.updateOne({ _id: a._id }, grade(saved, a.answers));
    }
    return saved;
  }

  @Delete('exams/:id')
  async remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    await this.attempts.deleteMany({ exam: id });
    await this.exams.deleteOne({ _id: id });
    return { ok: true };
  }

  @Get('exams/:id/results')
  async results(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    await this.service.closeExpired();
    const exam = await this.find(id);
    const attempts = await this.attempts.find({ exam: id }).sort({ score: -1 })
      .populate('student', 'name code guardianPhone').lean();
    const missing = await this.students.find({
      batch: { $in: exam.batches },
      _id: { $nin: attempts.flatMap((a) => (a.student ? [a.student._id] : [])) },
    }).sort({ code: 1 }).lean();
    return { exam, total: totalMarks(exam), attempts, missing };
  }

  @Put('attempts/:id/marks')
  async mark(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: MarksDto) {
    const attempt = await this.attempts.findById(id).lean();
    if (!attempt?.submittedAt) throw new NotFoundException('No submitted answer sheet found');
    const exam = await this.find(attempt.exam);
    const given = new Map(dto.marks.map((m) => [m.question, m.marks]));
    for (const q of exam.questions) {
      if ((given.get(String(q._id)) ?? 0) > q.marks) throw new BadRequestException(`Marks cannot be above ${q.marks} for "${q.text.slice(0, 40)}"`);
    }
    const answers = attempt.answers.map((a) => ({ ...a, marks: given.get(String(a.question)) ?? a.marks }));
    await this.attempts.updateOne({ _id: id }, grade(exam, answers));
    return { ok: true };
  }

  /** Lets the student sit the exam again. */
  @Delete('attempts/:id')
  async removeAttempt(@Param('id', ParseObjectIdPipe) id: Types.ObjectId) {
    await this.attempts.deleteOne({ _id: id });
    return { ok: true };
  }

  private async find(id: Types.ObjectId) {
    const exam = await this.exams.findById(id).lean();
    if (!exam) throw new NotFoundException('Exam not found');
    return exam;
  }

  private async clean(dto: ExamDto) {
    if (dto.endsAt <= dto.startsAt) throw new BadRequestException('The exam must close after it opens');
    const questions = dto.questions.map(cleanQuestion);
    if (new Set(questions.map((q) => String(q._id))).size !== questions.length) throw new BadRequestException('Duplicate question ID');
    for (const type of ['short', 'written'] as const) {
      const limit = type === 'short' ? dto.shortLimit : dto.writtenLimit;
      if (!limit) continue;
      const group = questions.filter((q) => q.type === type);
      if (limit > group.length || group.some((q) => q.marks !== group[0].marks)) {
        throw new BadRequestException('For an optional section, use equal marks and a valid number of required answers.');
      }
    }
    const batches = dto.batches.map((b) => new Types.ObjectId(b));
    if (batches.length && await this.batches.countDocuments({ _id: { $in: batches } }) !== batches.length) {
      throw new BadRequestException('Choose existing batches and select each batch only once.');
    }
    return { ...dto, batches, questions };
  }
}
