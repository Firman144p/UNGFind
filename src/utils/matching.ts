import { ReportItem, ReportMatchItem } from '../types';

const STOP_WORDS = new Set([
  'dan',
  'di',
  'ke',
  'dari',
  'yang',
  'ini',
  'itu',
  'dengan',
  'untuk',
  'pada',
  'ada',
  'tidak',
  'atau',
  'saat',
  'dekat',
  'sekitar',
  'lantai',
  'ruang',
  'gedung',
  'kampus',
  'ung',
  'barang',
  'hilang',
  'ditemukan',
  'temuan',
  'warna',
  'the',
  'and',
  'with',
  'near',
  'found',
  'lost',
  'item',
]);

function tokenize(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
  return new Set(cleaned);
}

function daysBetween(dateA: string, dateB: string): number | null {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.abs(Math.round((a - b) / (1000 * 60 * 60 * 24)));
}

function scorePair(target: ReportItem, candidate: ReportItem): ReportMatchItem | null {
  if (target.id === candidate.id) return null;
  if (target.type === candidate.type) return null;
  if (candidate.status === 'Rejected' || candidate.status === 'Resolved') return null;

  let score = 0;
  const reasons: string[] = [];

  if (target.category === candidate.category) {
    score += 35;
    reasons.push('Kategori sama');
  }

  const areaA = (target.campusArea || '').trim().toLowerCase();
  const areaB = (candidate.campusArea || '').trim().toLowerCase();
  const locA = tokenize(target.location || '');
  const locB = tokenize(candidate.location || '');

  if (areaA && areaB && areaA === areaB) {
    score += 25;
    reasons.push('Area kampus sama');
  } else {
    let locOverlap = 0;
    for (const token of locA) {
      if (locB.has(token)) locOverlap += 1;
    }
    if (locOverlap > 0) {
      score += 12;
      reasons.push('Lokasi berdekatan');
    }
  }

  const dayDiff = daysBetween(target.incidentDate, candidate.incidentDate);
  if (dayDiff !== null) {
    if (dayDiff <= 1) {
      score += 20;
      reasons.push('Tanggal sangat dekat');
    } else if (dayDiff <= 3) {
      score += 14;
      reasons.push('Selisih <= 3 hari');
    } else if (dayDiff <= 7) {
      score += 8;
      reasons.push('Selisih <= 7 hari');
    } else if (dayDiff <= 14) {
      score += 4;
    }
  }

  const textA = tokenize(`${target.title} ${target.description}`);
  const textB = tokenize(`${candidate.title} ${candidate.description}`);
  let wordHits = 0;
  for (const token of textA) {
    if (textB.has(token)) wordHits += 1;
  }
  if (wordHits > 0) {
    const keywordScore = Math.min(20, wordHits * 7);
    score += keywordScore;
    reasons.push(`${wordHits} kata kunci cocok`);
  }

  if (score < 35) return null;

  return {
    report: candidate,
    score: Math.min(100, score),
    reasons: reasons.slice(0, 3),
  };
}

export function findReportMatches(
  target: ReportItem,
  pool: ReportItem[],
  limit = 4
): ReportMatchItem[] {
  if (target.status === 'Rejected' || target.status === 'Resolved') return [];

  const matches: ReportMatchItem[] = [];
  for (const candidate of pool) {
    const scored = scorePair(target, candidate);
    if (scored) matches.push(scored);
  }

  return matches
    .sort((a, b) => b.score - a.score || b.report.createdAtMs - a.report.createdAtMs)
    .slice(0, limit);
}

export function countMatchesForReport(target: ReportItem, pool: ReportItem[]): number {
  if (target.status === 'Rejected' || target.status === 'Resolved') return 0;
  let count = 0;
  for (const candidate of pool) {
    if (scorePair(target, candidate)) count += 1;
  }
  return count;
}

export function findTopMatchesForUser(
  myReports: ReportItem[],
  allReports: ReportItem[],
  limit = 4
): { sourceReport: ReportItem; match: ReportMatchItem }[] {
  const results: { sourceReport: ReportItem; match: ReportMatchItem }[] = [];
  const seenCandidateIds = new Set<string>();

  for (const mine of myReports) {
    if (mine.status === 'Rejected' || mine.status === 'Resolved') continue;
    const matches = findReportMatches(mine, allReports, 2);
    for (const match of matches) {
      if (match.report.reporterId === mine.reporterId) continue;
      if (seenCandidateIds.has(match.report.id)) continue;
      seenCandidateIds.add(match.report.id);
      results.push({ sourceReport: mine, match });
    }
  }

  return results
    .sort((a, b) => b.match.score - a.match.score)
    .slice(0, limit);
}
