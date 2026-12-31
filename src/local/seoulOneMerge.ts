import {
  InpatientSettlementSeoulOne,
  OutpatientPaymentSeoulOne,
  parseInpatientsSeoulOne,
  parseOutpatientsSeoulOne,
  ParsedFile,
  parseReceptionsSeoulOne,
  ReceptionSeoulOne,
} from "./excel/seoulOneExcel";

export type CareKind = "외래" | "입원";

export interface VisitDetailSeoulOne {
  kind: CareKind;
  patientType: string;
  department: string;
  admissionDate?: string;
  dischargeDate?: string;
  days?: number;
}

export interface MergedDataSeoulOne {
  chartNumber: number;
  visitDate: string; // 외래: 진료일, 입원: 입원일 (마케팅 성과를 유입 시점 기준으로 보기 위함)
  totalCost: number;
  visitType: string;
  age: number | null;
  address: string;
  route: string; // 내원동기
  route1: string; // 내원경로
  visitDetail: VisitDetailSeoulOne;
}

export interface SeoulOneFiles {
  outpatient: ArrayBuffer[];
  inpatient: ArrayBuffer[];
  reception: ArrayBuffer[];
}

export interface SeoulOneSummary {
  outpatientCount: number;
  outpatientCost: number;
  inpatientCount: number;
  inpatientCost: number; // 퇴원일 기준 파일 합계와 대조하는 값
}

export interface SeoulOneMergeResult {
  records: MergedDataSeoulOne[];
  uploadedDates: string[];
  summary: SeoulOneSummary;
  warnings: string[];
}

type Demographics = Pick<MergedDataSeoulOne, "age" | "address" | "route" | "route1">;

const VISIT_TYPE_PRIORITY = ["재진", "초진", "신환"];
const EMPTY_DEMOGRAPHICS: Demographics = { age: null, address: "N/D", route: "", route1: "" };
const visitKey = (chartNumber: number, date: string) => `${chartNumber}|${date}`;

// 같은 환자·같은 날짜의 수납(여러 회차/여러 과)은 방문 1건으로 합친다.
function groupByVisit<T extends { chartNumber: number; totalCost: number }>(
  rows: T[],
  dateOf: (row: T) => string
): Map<string, T> {
  const grouped = new Map<string, T>();
  for (const row of rows) {
    const key = visitKey(row.chartNumber, dateOf(row));
    const existing = grouped.get(key);
    if (existing) existing.totalCost += row.totalCost;
    else grouped.set(key, { ...row });
  }
  return grouped;
}

// 기간이 겹치는 파일을 함께 올려도 두 번 더하지 않도록, 파일끼리는 나중 파일 값으로 덮어쓴다.
function mergeFiles<T extends { chartNumber: number; totalCost: number }>(
  files: ParsedFile<T>[],
  dateOf: (row: T) => string
): T[] {
  const grouped = files.flatMap((file) => [...groupByVisit(file.records, dateOf)]);
  return [...new Map(grouped).values()];
}

function buildVisitTypes(receptions: ReceptionSeoulOne[]): Map<string, string> {
  const visitTypes = new Map<string, string>();
  for (const { chartNumber, visitDate, visitType } of receptions) {
    const key = visitKey(chartNumber, visitDate);
    const current = visitTypes.get(key) ?? "";
    if (VISIT_TYPE_PRIORITY.indexOf(visitType) > VISIT_TYPE_PRIORITY.indexOf(current)) {
      visitTypes.set(key, visitType);
    }
  }
  return visitTypes;
}

function fillDemographics(base: Demographics, reception: ReceptionSeoulOne): Demographics {
  return {
    age: base.age ?? reception.age,
    address: base.address !== "N/D" ? base.address : reception.address,
    route: base.route || reception.motive,
    route1: base.route1 || reception.path,
  };
}

function buildDemographics(receptions: ReceptionSeoulOne[]): Map<number, Demographics> {
  const byChart = new Map<number, Demographics>();
  for (const reception of receptions) {
    const base = byChart.get(reception.chartNumber) ?? EMPTY_DEMOGRAPHICS;
    byChart.set(reception.chartNumber, fillDemographics(base, reception));
  }
  return byChart;
}

function toOutpatientRecord(
  row: OutpatientPaymentSeoulOne,
  visitTypes: Map<string, string>,
  demographics: Map<number, Demographics>
): MergedDataSeoulOne {
  const { chartNumber, visitDate, totalCost, patientType, department } = row;
  return {
    chartNumber,
    visitDate,
    totalCost,
    visitType: visitTypes.get(visitKey(chartNumber, visitDate)) ?? "재진",
    ...(demographics.get(chartNumber) ?? EMPTY_DEMOGRAPHICS),
    visitDetail: { kind: "외래", patientType, department },
  };
}

// 신환은 외래 방문에서 이미 세므로 입원 건은 재진으로 둔다.
function toInpatientRecord(
  row: InpatientSettlementSeoulOne,
  demographics: Map<number, Demographics>
): MergedDataSeoulOne {
  const { chartNumber, totalCost, patientType, department } = row;
  const { admissionDate, dischargeDate, days } = row;
  return {
    chartNumber,
    visitDate: admissionDate,
    totalCost,
    visitType: "재진",
    ...(demographics.get(chartNumber) ?? EMPTY_DEMOGRAPHICS),
    visitDetail: { kind: "입원", patientType, department, admissionDate, dischargeDate, days },
  };
}

function unmatchedWarnings(
  outpatients: OutpatientPaymentSeoulOne[],
  visitTypes: Map<string, string>
): string[] {
  const unmatched = outpatients.filter(
    (row) => !visitTypes.has(visitKey(row.chartNumber, row.visitDate))
  ).length;
  if (unmatched === 0) return [];
  return [
    `외래 ${outpatients.length}건 중 ${unmatched}건이 접수자 명부에 없어 재진으로 처리했습니다.`,
  ];
}

const sumCost = (rows: { totalCost: number }[]) =>
  rows.reduce((sum, row) => sum + row.totalCost, 0);

// 업로드 달력에는 입원일이 아니라 "파일의 날짜"를 표시한다.
// 입원일을 넣으면 외래를 올리지 않은 날도 업로드된 것으로 보인다.
function collectUploadedDates(
  outpatients: OutpatientPaymentSeoulOne[],
  inpatients: InpatientSettlementSeoulOne[]
): string[] {
  const dates = [
    ...outpatients.map((row) => row.visitDate),
    ...inpatients.map((row) => row.accountingDate),
  ];
  return [...new Set(dates)].sort();
}

export function mergeSeoulOneFiles(files: SeoulOneFiles): SeoulOneMergeResult {
  const parsedOut = parseOutpatientsSeoulOne(files.outpatient);
  const parsedIn = parseInpatientsSeoulOne(files.inpatient);
  const receptions = parseReceptionsSeoulOne(files.reception).flatMap((f) => f.records);
  const outpatients = mergeFiles(parsedOut, (row) => row.visitDate);
  const inpatients = mergeFiles(parsedIn, (row) => row.admissionDate);
  const visitTypes = buildVisitTypes(receptions);
  const demographics = buildDemographics(receptions);

  return {
    records: [
      ...outpatients.map((row) => toOutpatientRecord(row, visitTypes, demographics)),
      ...inpatients.map((row) => toInpatientRecord(row, demographics)),
    ],
    uploadedDates: collectUploadedDates(outpatients, inpatients),
    summary: {
      outpatientCount: outpatients.length,
      outpatientCost: sumCost(outpatients),
      inpatientCount: inpatients.length,
      inpatientCost: sumCost(inpatients),
    },
    warnings: [
      ...parsedOut.flatMap((file) => file.warnings),
      ...parsedIn.flatMap((file) => file.warnings),
      ...unmatchedWarnings(outpatients, visitTypes),
    ],
  };
}
