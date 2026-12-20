export type Ref = { _id: string; name: string };
export type BatchRef = Ref & { classLevel?: number };
/** Attendance so far: how many times someone was marked, and how many of those they came. */
type Attended = { marked: number; attended: number };
export type WeeklySchedule = { days: number[]; startTime: string; endTime: string };
// Batches created before the weekday picker can still have a free-text schedule.
export type Batch = BatchRef & Attended & { schedule: WeeklySchedule | string; studentCount: number };
export type Student = Ref & { code: number; phone: string; guardianName: string; guardianPhone: string; batch: BatchRef };
export type StudentListed = Student & Attended;
export type Login = Ref & { code: number; guardianPhone: string; pin: string };
export type Status = 'present' | 'late' | 'absent';
export type Session = { _id: string; batch: BatchRef; date: string; time: string; topic: string; marked: number; absent: number };
export type Question = {
  _id?: string; type: 'mcq' | 'blank' | 'truefalse' | 'matching' | 'short' | 'written';
  text: string; options: string[]; correct: number | null; marks: number;
  accepted?: string[]; prompts?: string[]; matchKey?: number[]; markSplit?: string;
};
export type Exam = {
  _id: string; title: string; instructions: string; batches: string[]; openLink: boolean;
  startsAt: string; endsAt: string; durationMinutes: number; negativeMarks?: number; shuffle?: boolean;
  questions: Question[]; started: boolean; shortLimit?: number; writtenLimit?: number;
};
export type ExamRow = Omit<Exam, 'batches' | 'questions' | 'started'> & {
  batches: BatchRef[]; questionCount: number; total: number; submitted: number; toMark: number;
};
