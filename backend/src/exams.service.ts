import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { grade } from './grading.js';
import { Attempt, Exam } from './schemas.js';

/** Slow phones and networks: a submit may land this long after the deadline and still count. */
export const GRACE_MS = 30_000;

@Injectable()
export class ExamsService {
  constructor(
    @InjectModel(Exam.name) private readonly exams: Model<Exam>,
    @InjectModel(Attempt.name) private readonly attempts: Model<Attempt>,
  ) {}

  /** Students who lost connection or closed the page are marked on their last saved answers. */
  async closeExpired() {
    const open = await this.attempts.find({ submittedAt: null, deadline: { $lt: new Date(Date.now() - GRACE_MS) } }).lean();
    if (!open.length) return;
    const exams = await this.exams.find({ _id: { $in: open.map((a) => a.exam) } }).lean();
    const byId = new Map(exams.map((e) => [String(e._id), e]));
    for (const attempt of open) {
      const exam = byId.get(String(attempt.exam));
      if (exam) await this.finish(attempt, exam, attempt.answers, attempt.deadline);
    }
  }

  /** Filtering on submittedAt makes a double submit harmless: only the first one counts. */
  finish(attempt: { _id: Types.ObjectId }, exam: Exam, answers: Parameters<typeof grade>[1], submittedAt = new Date()) {
    return this.attempts.updateOne({ _id: attempt._id, submittedAt: null }, { ...grade(exam, answers), submittedAt });
  }
}
