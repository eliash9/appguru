import { db, Student } from '@db/db';

const demoStudents: Student[] = Array.from({length: 30}).map((_,i) => ({
  id: crypto.randomUUID(),
  nis: `NIS${(1000+i).toString()}`,
  nama: `Siswa ${i+1}`,
  kelas: i<15 ? 'XI-IPA-1' : 'XI-IPA-2',
  updatedAt: Date.now()
}));

export async function seedInitialData(){
  const count = await db.students.count();
  if (count === 0) {
    await db.students.bulkAdd(demoStudents);
  }
}

