import Dexie, { Table } from 'dexie';

export interface Student { id: string; nis: string; nama: string; kelas: string; updatedAt: number; }
export interface AttendanceSession { id:string; kelas:string; mapel:string; tanggal:string; jamKe:number; jamMulai?: string; jamAkhir?: string; catatan?: string; synced:boolean; updatedAt:number; }
export interface AttendanceRow { id:string; sessionId:string; studentId:string; status:'H'|'I'|'S'|'A'|'T'; note?:string; synced:boolean; updatedAt:number; }
export interface Grade { id:string; studentId:string; mapel:string; komponen:string; tanggal?: string; skor:number; max:number; synced:boolean; updatedAt:number; }
export interface Plan { id:string; mapel:string; kelas:string; title:string; body:string; files?:string[]; synced:boolean; updatedAt:number; }
export interface QueueItem { id:string; type:string; payload:any; tries:number; lastError?:string; createdAt:number; }
export interface KV { key: string; value: any }
export interface Class { id: string; name: string; updatedAt: number }

export class AppDB extends Dexie {
  students!: Table<Student,'id'>;
  attendanceSessions!: Table<AttendanceSession,'id'>;
  attendanceRows!: Table<AttendanceRow,'id'>;
  grades!: Table<Grade,'id'>;
  plans!: Table<Plan,'id'>;
  outbox!: Table<QueueItem,'id'>;
  kv!: Table<KV,'key'>;
  classes!: Table<Class,'id'>;

  constructor(){
    super('guru-db');
    this.version(1).stores({
      students: 'id, nis, kelas, updatedAt',
      attendanceSessions: 'id, kelas, mapel, tanggal, jamKe, synced, updatedAt',
      attendanceRows: 'id, sessionId, studentId, status, synced, updatedAt',
      grades: 'id, studentId, mapel, komponen, synced, updatedAt',
      plans: 'id, mapel, kelas, synced, updatedAt',
      outbox: 'id, type, createdAt'
    });
    this.version(2).stores({
      kv: 'key'
    });
    this.version(3).stores({
      // Add compound unique keys to avoid duplicates
      students: 'id, nis, kelas, updatedAt',
      attendanceSessions: 'id, &[kelas+mapel+tanggal+jamKe], kelas, mapel, tanggal, jamKe, synced, updatedAt',
      attendanceRows: 'id, &[sessionId+studentId], sessionId, studentId, status, synced, updatedAt',
      grades: 'id, studentId, mapel, komponen, synced, updatedAt',
      plans: 'id, mapel, kelas, synced, updatedAt',
      outbox: 'id, type, createdAt',
      kv: 'key'
    });
    this.version(4).stores({
      classes: 'id, name, updatedAt'
    });
    this.version(5).stores({
      grades: 'id, studentId, mapel, komponen, tanggal, synced, updatedAt'
    });
  }
}
export const db = new AppDB();
