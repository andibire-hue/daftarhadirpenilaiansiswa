import { ClassTpDefinition, StudentGrade } from '../types';

export const MAX_TP_COUNT = 12;

export function getTpListFromDefinition(
  tpDef?: Partial<ClassTpDefinition> | null
): string[] {
  if (tpDef?.tpList && Array.isArray(tpDef.tpList) && tpDef.tpList.length > 0) {
    return tpDef.tpList.slice(0, MAX_TP_COUNT).map((item, idx) => {
      const cleaned = String(item ?? '').trim().slice(0, 300);
      return cleaned || `Tujuan Pembelajaran ${idx + 1}`;
    });
  }
  return [
    String(tpDef?.tp1 || 'Tujuan Pembelajaran 1').slice(0, 300),
    String(tpDef?.tp2 || 'Tujuan Pembelajaran 2').slice(0, 300),
    String(tpDef?.tp3 || 'Tujuan Pembelajaran 3').slice(0, 300),
    String(tpDef?.tp4 || 'Tujuan Pembelajaran 4').slice(0, 300),
  ];
}

export function getStudentTpScores(
  student: Pick<
    StudentGrade,
    'tp1Score' | 'tp2Score' | 'tp3Score' | 'tp4Score' | 'dailyScore' | 'tpScores'
  >,
  tpCount: number = 4
): number[] {
  const safeCount = Math.max(1, Math.min(MAX_TP_COUNT, tpCount));
  const legacy = [
    student.tp1Score ?? student.dailyScore ?? 0,
    student.tp2Score ?? student.dailyScore ?? 0,
    student.tp3Score ?? student.dailyScore ?? 0,
    student.tp4Score ?? student.dailyScore ?? 0,
  ];
  const out: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const fromArr = student.tpScores?.[i];
    if (fromArr !== undefined && !isNaN(Number(fromArr))) {
      out.push(Math.min(100, Math.max(0, Number(fromArr))));
    } else if (i < 4) {
      out.push(Math.min(100, Math.max(0, Number(legacy[i]) || 0)));
    } else {
      out.push(0);
    }
  }
  return out;
}

export function calculateTpAverageFromList(tpScores: number[]): number {
  if (!tpScores || tpScores.length === 0) return 0;
  const sum = tpScores.reduce((acc, val) => acc + (Number(val) || 0), 0);
  return Number((sum / tpScores.length).toFixed(2));
}

export function calculateFinalScoreFromList(
  tpScores: number[],
  practicalScore: number,
  midtermScore: number,
  finalScore: number
): number {
  const safeTp = tpScores && tpScores.length > 0 ? tpScores : [0];
  const tpSum = safeTp.reduce((acc, val) => acc + (Number(val) || 0), 0);
  const totalSum =
    tpSum +
    (Number(practicalScore) || 0) +
    (Number(midtermScore) || 0) +
    (Number(finalScore) || 0);
  const divisor = safeTp.length + 3;
  return Number((totalSum / divisor).toFixed(2));
}

export function calculateTpAverage(
  tp1Score: number,
  tp2Score: number,
  tp3Score: number,
  tp4Score: number
): number {
  const sum = tp1Score + tp2Score + tp3Score + tp4Score;
  return Number((sum / 4).toFixed(2));
}

export function calculateFinalScore(
  tp1Score: number,
  tp2Score: number,
  tp3Score: number,
  tp4Score: number,
  practicalScore: number,
  midtermScore: number,
  finalScore: number
): number {
  const sum =
    tp1Score +
    tp2Score +
    tp3Score +
    tp4Score +
    practicalScore +
    midtermScore +
    finalScore;
  const average = sum / 7;
  return Number(average.toFixed(2));
}

export function calculatePredicate(finalReportScore: number): 'A' | 'B' | 'C' | 'D' {
  if (finalReportScore >= 88) return 'A';
  if (finalReportScore >= 76) return 'B';
  if (finalReportScore >= 65) return 'C';
  return 'D';
}

export function calculateStatus(finalReportScore: number, kktp: number = 70): 'Tuntas' | 'Remedial' {
  return finalReportScore >= kktp ? 'Tuntas' : 'Remedial';
}

export function recalculateStudentWithTpCount(
  student: StudentGrade,
  tpCount: number,
  kktp: number = 70
): StudentGrade {
  const tpScores = getStudentTpScores(student, tpCount);
  const dailyScore = calculateTpAverageFromList(tpScores);
  const finalReportScore = calculateFinalScoreFromList(
    tpScores,
    student.practicalScore,
    student.midtermScore,
    student.finalScore
  );
  return {
    ...student,
    tp1Score: tpScores[0] ?? 0,
    tp2Score: tpScores[1] ?? 0,
    tp3Score: tpScores[2] ?? 0,
    tp4Score: tpScores[3] ?? 0,
    tpScores,
    dailyScore,
    finalReportScore,
    predicate: calculatePredicate(finalReportScore),
    status: calculateStatus(finalReportScore, kktp),
  };
}

export function getPredicateDescription(predicate: 'A' | 'B' | 'C' | 'D'): string {
  switch (predicate) {
    case 'A': return 'Sangat Baik';
    case 'B': return 'Baik';
    case 'C': return 'Cukup';
    case 'D': return 'Perlu Bimbingan';
  }
}
