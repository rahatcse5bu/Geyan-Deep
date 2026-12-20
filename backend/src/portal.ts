import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Put, Req, Res,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel, ParseObjectIdPipe } from '@nestjs/mongoose';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsInt, IsMongoId, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { Model, Types } from 'mongoose';
import { Auth, checkPin, limitedLogin, Public } from './auth.js';
import { ExamsService, GRACE_MS } from './exams.service.js';
import { totalMarks } from './grading.js';
import { Attempt, Exam, Session, Student } from './schemas.js';
import { asciiDigits, bdDay, normalizePhone } from './text.js';

class LoginDto {
  @Transform(({ value }) => Number(asciiDigits(value))) @IsInt({ message: 'সঠিক আইডি লিখুন' }) code: number;
  @Transform(({ value }) => asciiDigits(value).trim()) @Matches(/^\d{6}$/, { message: 'পিন ৬ সংখ্যার হবে' }) pin: string;
}

class StartDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
}

class AnswerDto {
  @IsMongoId() question: string;
  @IsOptional() @IsInt() @Min(0) @Max(7) choice?: number | null;
  @IsOptional() @IsString() @MaxLength(20_000) text?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsInt({ each: true }) @Min(-1, { each: true }) matches?: number[];
}

class AnswersDto {
  @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => AnswerDto) answers: AnswerDto[];
}

type Lean<T> = T & { _id: Types.ObjectId };

/** The same attempt always gets the same order, so a reload never moves the questions. */
const shuffled = (questions: Exam['questions'], attempt: Types.ObjectId) => {
  const place = (q: Exam['questions'][number]) => createHash('sha256').update(`${attempt}${q._id}`).digest('hex');
  return [...questions].sort((a, b) => (place(a) < place(b) ? -1 : 1));
};

type Visitor = { student: Lean<Student> | null; attempt: Lean<Attempt> | null };

/** Everything students and guests can reach. Messages are in Bangla because they are shown as they are. */
@Public()
@Controller('portal')
export class PortalController {
  constructor(
    @InjectModel(Student.name) private readonly students: Model<Student>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(Exam.name) private readonly exams: Model<Exam>,
    @InjectModel(Attempt.name) private readonly attempts: Model<Attempt>,
    private readonly service: ExamsService,
    private readonly auth: Auth,
  ) {}

  // A fresh database must enforce one attempt per student or guest before the first start request.
  async onModuleInit() {
    await this.attempts.init();
  }

  @Post('login')
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const student = await this.students.findOne({ code: dto.code }).select('+pinHash').lean();
    const ok = await limitedLogin(`student:${dto.code}`, 'অনেকবার ভুল হয়েছে। ৫ মিনিট পর আবার চেষ্টা করুন।', async () =>
      !!student && checkPin(dto.pin, student.pinHash));
    if (!ok || !student) throw new UnauthorizedException('আইডি বা পিন ভুল হয়েছে');
    this.auth.signIn(res, 'student', 'student', String(student._id), 30);
    return { ok: true };
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('student');
    return { ok: true };
  }

  @Get('me')
  async me(@Req() req: Request) {
    const student = await this.student(req);
    if (!student) throw new UnauthorizedException('লগইন করুন');
    await this.service.closeExpired();
    const [attempts, sessions, classes] = await Promise.all([
      this.attempts.find({ student: student._id }).lean(),
      this.sessions.find({ 'attendance.student': student._id }).sort({ date: -1 }).lean(),
      this.sessions.find({ batch: student.batch, date: { $gte: bdDay() } }).sort({ date: 1, time: 1 }).limit(4).select('date time topic').lean(),
    ]);
    const exams = await this.exams.find({ $or: [{ batches: student.batch }, { _id: { $in: attempts.map((a) => a.exam) } }] })
      .sort({ startsAt: -1 }).lean();
    return {
      name: student.name,
      code: student.code,
      now: new Date(),
      classes,
      exams: exams.map((e) => {
        const a = attempts.find((x) => x.exam.equals(e._id));
        return {
          _id: e._id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, durationMinutes: e.durationMinutes,
          total: totalMarks(e),
          attempt: a ? { submittedAt: a.submittedAt, score: a.score, graded: a.graded } : null,
        };
      }),
      attendance: sessions.map((s) => ({
        _id: s._id, date: s.date, topic: s.topic,
        status: s.attendance.find((r) => r.student.equals(student._id))!.status,
      })),
    };
  }

  @Get('exams/:id')
  async view(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Req() req: Request) {
    await this.service.closeExpired();
    const exam = await this.exam(id);
    return this.show(exam, await this.visitor(req, exam));
  }

  @Post('exams/:id/start')
  async start(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: StartDto,
    @Req() req: Request, @Res({ passthrough: true }) res: Response,
  ) {
    const exam = await this.exam(id);
    const visitor = await this.visitor(req, exam);
    if (visitor.attempt) return this.show(exam, visitor);

    const access = this.access(exam, visitor);
    if (access === 'login') throw new UnauthorizedException('এই পরীক্ষা দিতে লগইন করুন');
    if (access === 'denied') throw new ForbiddenException('এই পরীক্ষা আপনার ব্যাচের জন্য নয়');
    const now = new Date();
    if (now < exam.startsAt) throw new ForbiddenException('পরীক্ষা এখনো শুরু হয়নি');
    if (now >= exam.endsAt) throw new ForbiddenException('পরীক্ষার সময় শেষ হয়ে গেছে');

    let person: Partial<Attempt>;
    if (visitor.student) person = { student: visitor.student._id };
    else {
      const guestName = dto.name?.trim();
      const guestPhone = normalizePhone(dto.phone);
      if (!guestName) throw new ForbiddenException('আপনার নাম লিখুন');
      if (!guestPhone) throw new ForbiddenException('সঠিক মোবাইল নম্বর লিখুন, যেমন 01XXXXXXXXX');
      person = { guestName, guestPhone };
    }
    const deadline = new Date(Math.min(now.getTime() + exam.durationMinutes * 60_000, exam.endsAt.getTime()));
    try {
      const attempt = (await this.attempts.create({ ...person, exam: exam._id, startedAt: now, deadline })).toObject();
      if (!visitor.student) this.auth.signIn(res, `guest_${exam._id}`, 'guest', String(attempt._id), 30);
      return this.show(exam, { student: visitor.student, attempt });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      // A double tap on "start" lands here for students: hand back the attempt that won.
      if (visitor.student) return this.show(exam, await this.visitor(req, exam));
      throw new ConflictException('এই মোবাইল নম্বর দিয়ে পরীক্ষাটি আগেই শুরু করা হয়েছে');
    }
  }

  @Put('exams/:id/answers')
  async save(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: AnswersDto, @Req() req: Request) {
    const exam = await this.exam(id);
    const attempt = await this.ownAttempt(exam, req);
    const saved = await this.attempts.updateOne(
      { _id: attempt._id, submittedAt: null, deadline: { $gte: new Date(Date.now() - GRACE_MS) } },
      { answers: this.toAnswers(exam, dto) },
    );
    if (!saved.matchedCount) throw new ForbiddenException('সময় শেষ, উত্তর আর বদলানো যাবে না');
    return { ok: true };
  }

  @Post('exams/:id/submit')
  async submit(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @Body() dto: AnswersDto, @Req() req: Request) {
    const exam = await this.exam(id);
    const attempt = await this.ownAttempt(exam, req);
    const inTime = Date.now() <= attempt.deadline.getTime() + GRACE_MS;
    if (!attempt.submittedAt) await this.service.finish(attempt, exam, inTime ? this.toAnswers(exam, dto) : attempt.answers);
    return this.show(exam, await this.visitor(req, exam));
  }

  private toAnswers(exam: Exam, dto: AnswersDto) {
    const pending = new Map(exam.questions.map((q) => [String(q._id), q]));
    const remaining = { short: exam.shortLimit || Infinity, written: exam.writtenLimit || Infinity };
    return dto.answers.map((a) => {
      const q = pending.get(a.question);
      if (!q) throw new BadRequestException('প্রশ্নের নম্বর সঠিক নয়');
      pending.delete(a.question);
      const empty = { question: q._id, choice: null, text: '' };
      if (q.type === 'mcq' || q.type === 'truefalse') {
        if (a.choice != null && a.choice >= q.options.length) throw new BadRequestException('সঠিক বিকল্প বেছে নিন');
        return { ...empty, choice: a.choice ?? null };
      }
      if (q.type === 'matching') {
        // A -1 keeps an unanswered row in its original position.
        const matches = a.matches ?? [];
        const chosen = matches.filter((n) => n >= 0);
        if (matches.length > q.prompts!.length || chosen.some((n) => n >= q.options.length) ||
            new Set(chosen).size !== chosen.length) throw new BadRequestException('প্রতিটি সারির জন্য আলাদা উত্তর বেছে নিন');
        return { ...empty, matches };
      }
      const text = a.text ?? '';
      if (q.type !== 'blank' && text.trim() && --remaining[q.type] < 0) {
        throw new BadRequestException('নির্ধারিত সংখ্যার বেশি প্রশ্নের উত্তর দেওয়া যাবে না');
      }
      return { ...empty, text };
    });
  }

  private async exam(id: Types.ObjectId) {
    const exam = await this.exams.findById(id).lean();
    if (!exam) throw new NotFoundException('পরীক্ষাটি পাওয়া যায়নি');
    return exam;
  }

  private async student(req: Request) {
    const id = this.auth.who(req, 'student', 'student');
    return id ? this.students.findById(id).lean() : null;
  }

  private async visitor(req: Request, exam: Lean<Exam>): Promise<Visitor> {
    const student = await this.student(req);
    if (student) return { student, attempt: await this.attempts.findOne({ exam: exam._id, student: student._id }).lean() };
    const guest = this.auth.who(req, `guest_${exam._id}`, 'guest');
    return { student: null, attempt: guest ? await this.attempts.findOne({ _id: guest, exam: exam._id }).lean() : null };
  }

  private async ownAttempt(exam: Lean<Exam>, req: Request) {
    const { attempt } = await this.visitor(req, exam);
    if (!attempt) throw new ForbiddenException('আগে পরীক্ষা শুরু করুন');
    return attempt;
  }

  private access(exam: Exam, { student, attempt }: Visitor) {
    if (attempt) return 'ok';
    if (!student) return exam.openLink ? 'guest' : 'login';
    return exam.openLink || exam.batches.some((b) => b.equals(student.batch)) ? 'ok' : 'denied';
  }

  /** Questions appear only after starting, and the correct answers only once the exam has closed for everyone. */
  private show(exam: Lean<Exam>, visitor: Visitor) {
    const { attempt } = visitor;
    const now = new Date();
    const reveal = !!attempt?.submittedAt && now >= exam.endsAt;
    return {
      _id: exam._id, title: exam.title, instructions: exam.instructions, startsAt: exam.startsAt, endsAt: exam.endsAt,
      durationMinutes: exam.durationMinutes, questionCount: exam.questions.length, total: totalMarks(exam),
      shortLimit: exam.shortLimit, writtenLimit: exam.writtenLimit,
      negativeMarks: exam.negativeMarks ?? 0,
      now,
      access: this.access(exam, visitor),
      name: visitor.student?.name ?? attempt?.guestName ?? null,
      attempt: attempt && {
        deadline: attempt.deadline, submittedAt: attempt.submittedAt,
        ...(attempt.submittedAt ? { score: attempt.score, graded: attempt.graded } : {}),
        answers: attempt.submittedAt && !reveal
          ? []
          : attempt.answers.map((a) => ({ question: a.question, choice: a.choice, text: a.text, matches: a.matches, marks: reveal ? a.marks : null })),
      },
      questions: attempt && (!attempt.submittedAt || reveal)
        ? (exam.shuffle ? shuffled(exam.questions, attempt._id) : exam.questions).map((q) => ({
            _id: q._id, type: q.type, text: q.text, options: q.options, marks: q.marks,
            prompts: q.prompts, markSplit: q.markSplit,
            ...(reveal ? { correct: q.correct, accepted: q.accepted, matchKey: q.matchKey } : {}),
          }))
        : null,
    };
  }
}
