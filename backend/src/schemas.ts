import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ _id: false })
export class WeeklySchedule {
  @Prop({ type: [Number], required: true }) days: number[];
  @Prop({ required: true }) startTime: string;
  @Prop({ required: true }) endTime: string;
}

@Schema({ timestamps: true })
export class Batch {
  @Prop({ type: Number, min: 1, max: 12 }) classLevel?: number;
  @Prop({ required: true }) name: string;
  @Prop({ type: SchemaFactory.createForClass(WeeklySchedule), required: true }) schedule: WeeklySchedule;
}

@Schema({ timestamps: true })
export class Student {
  @Prop({ required: true, unique: true }) code: number;
  @Prop({ required: true }) name: string;
  @Prop({ default: '' }) phone: string;
  @Prop({ default: '' }) guardianName: string;
  @Prop({ required: true }) guardianPhone: string;
  @Prop({ type: Types.ObjectId, ref: 'Batch', required: true, index: true }) batch: Types.ObjectId;
  @Prop({ required: true, select: false }) pinHash: string;
  @Prop({ type: String, select: false }) encryptedPin?: string | null;
}

export const STATUSES = ['present', 'late', 'absent'] as const;
export type Status = (typeof STATUSES)[number];

@Schema({ _id: false })
export class AttendanceRecord {
  @Prop({ type: Types.ObjectId, ref: 'Student', required: true }) student: Types.ObjectId;
  @Prop({ type: String, enum: STATUSES, required: true }) status: Status;
}

@Schema({ timestamps: true })
export class Session {
  @Prop({ type: Types.ObjectId, ref: 'Batch', required: true, index: true }) batch: Types.ObjectId;
  // Plain calendar text (YYYY-MM-DD, HH:mm), so no timezone can shift a class to another day.
  @Prop({ required: true, index: true }) date: string;
  @Prop({ default: '' }) time: string;
  @Prop({ default: '' }) topic: string;
  @Prop({ type: [SchemaFactory.createForClass(AttendanceRecord)], default: [] }) attendance: AttendanceRecord[];
}

export const QUESTION_TYPES = ['mcq', 'blank', 'truefalse', 'matching', 'short', 'written'] as const;
export type QuestionType = typeof QUESTION_TYPES[number];

@Schema()
export class Question {
  _id: Types.ObjectId;
  @Prop({ type: String, enum: QUESTION_TYPES, required: true }) type: QuestionType;
  @Prop({ required: true }) text: string;
  @Prop({ type: [String], default: [] }) options: string[];
  @Prop({ type: Number, default: null }) correct: number | null;
  @Prop({ type: [String], default: undefined }) accepted?: string[];
  @Prop({ type: [String], default: undefined }) prompts?: string[];
  @Prop({ type: [Number], default: undefined }) matchKey?: number[];
  @Prop() markSplit?: string;
  @Prop({ required: true }) marks: number;
}

@Schema({ timestamps: true })
export class Exam {
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) instructions: string;
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Batch' }], default: [] }) batches: Types.ObjectId[];
  // When true, anyone holding the link can sit the exam by giving a name and phone.
  @Prop({ default: false }) openLink: boolean;
  @Prop({ required: true }) startsAt: Date;
  @Prop({ required: true }) endsAt: Date;
  @Prop({ required: true }) durationMinutes: number;
  // Both are missing on exams saved before they existed, and lean() reads skip defaults.
  @Prop({ default: 0 }) negativeMarks?: number;
  @Prop({ default: false }) shuffle?: boolean;
  // Zero or missing means answer all questions of this type.
  @Prop({ default: 0 }) shortLimit?: number;
  @Prop({ default: 0 }) writtenLimit?: number;
  @Prop({ type: [SchemaFactory.createForClass(Question)], default: [] }) questions: Question[];
}

@Schema({ _id: false })
export class Answer {
  @Prop({ type: Types.ObjectId, required: true }) question: Types.ObjectId;
  @Prop({ type: Number, default: null }) choice: number | null;
  @Prop({ default: '' }) text: string;
  @Prop({ type: [Number], default: undefined }) matches?: number[];
  @Prop({ type: Number, default: null }) marks: number | null;
}

@Schema({ timestamps: true })
export class Attempt {
  @Prop({ type: Types.ObjectId, ref: 'Exam', required: true }) exam: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Student' }) student?: Types.ObjectId;
  @Prop() guestName?: string;
  @Prop() guestPhone?: string;
  @Prop({ required: true }) startedAt: Date;
  @Prop({ required: true }) deadline: Date;
  @Prop({ type: Date, default: null }) submittedAt: Date | null;
  @Prop({ type: [SchemaFactory.createForClass(Answer)], default: [] }) answers: Answer[];
  @Prop({ default: 0 }) score: number;
  @Prop({ default: false }) graded: boolean;
}

export const BatchSchema = SchemaFactory.createForClass(Batch);
export const StudentSchema = SchemaFactory.createForClass(Student);
export const SessionSchema = SchemaFactory.createForClass(Session);
export const ExamSchema = SchemaFactory.createForClass(Exam);
export const AttemptSchema = SchemaFactory.createForClass(Attempt);

// One attempt per student, and per guest phone number, for each exam.
AttemptSchema.index({ exam: 1, student: 1 }, { unique: true, partialFilterExpression: { student: { $exists: true } } });
AttemptSchema.index({ exam: 1, guestPhone: 1 }, { unique: true, partialFilterExpression: { guestPhone: { $exists: true } } });
