import { normalizeAge } from "../ExcelParser";
import {
  excelSerialToDateString,
  isValidChartNumber,
  parseAmount,
  parseChartNumber,
  readRows,
} from "./simEmrExcel";

// 서울원병원: 외래/입원 파일이 나뉘어 있다.
//  1) 외래 수납 내역  2) 입원수납 현황(입원일·퇴원일·금액 포함)  3) 접수자 명부

export interface OutpatientPaymentSeoulOne {
  chartNumber: number;
  visitDate: string;
  totalCost: number;
  patientType: string; // 공단/일반/자보/산재 등
  department: string;
}

export interface InpatientSettlementSeoulOne {
  chartNumber: number;
  admissionDate: string;
  dischargeDate: string;
  accountingDate: string;
  days: number;
  totalCost: number;
  carriedOverCost: number; // 외래이월
  patientType: string;
  department: string;
}

export interface ReceptionSeoulOne {
  chartNumber: number;
  visitDate: string;
  age: number | null;
  address: string;
  visitType: "신환" | "초진" | "재진";
  motive: string; // 내원동기
  path: string; // 내원경로
}

export interface ParsedFile<T> {
  records: T[];
  warnings: string[];
}

type Cell = string | number | boolean | Date | null | undefined;
type Row = Cell[];

interface Table {
  rows: Row[];
  get: (row: Row, header: string) => Cell;
}

const HEADER_SEARCH_LIMIT = 20;
const SECTION_PATTERN = /^<([^<>]+)>$/;

const compact = (value: Cell): string => String(value ?? "").replace(/\s+/g, "");
const text = (value: Cell): string => String(value ?? "").trim();

function toDateString(value: Cell): string | null {
  const digits = excelSerialToDateString(value).replace(/\D/g, "").slice(0, 8);
  if (digits.length !== 8) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

function openTable(buffer: ArrayBuffer, required: string[], label: string): Table {
  const all: Row[] = readRows(buffer);
  const headerIndex = all
    .slice(0, HEADER_SEARCH_LIMIT)
    .findIndex((row) => required.every((name) => Array.from(row, compact).includes(name)));
  if (headerIndex === -1) {
    throw new Error(`"${label}" 파일이 아닙니다. 필요한 컬럼: ${required.join(", ")}`);
  }
  const headers = Array.from(all[headerIndex], compact);
  return {
    rows: all.slice(headerIndex + 1),
    get: (row, header) => row[headers.indexOf(header)],
  };
}

// "<당일수납>", "<미수회입>" 같은 구획 제목을 따라가며 원하는 구획의 행만 남긴다.
// 미수회입은 이미 매출로 잡힌 금액의 입금이라 매출에 더하면 이중 집계가 된다.
function rowsInSection(table: Table, sectionHeader: string, section: string): Row[] {
  let current = "";
  return table.rows.filter((row) => {
    const title = compact(table.get(row, sectionHeader)).match(SECTION_PATTERN);
    if (title) current = title[1];
    return !title && current === section;
  });
}

// EMR이 찍어준 소계와 우리가 읽은 합계를 대조해 누락·취소 건을 드러낸다.
function subtotalWarnings(
  rows: Row[],
  readChart: (row: Row) => Cell,
  readCost: (row: Row) => Cell,
  parsedTotal: number,
  label: string
): string[] {
  const subtotals = rows.filter((row) => compact(readChart(row)).includes("소계"));
  if (subtotals.length === 0) return [`${label}: 소계 행이 없어 합계를 대조하지 못했습니다.`];
  const expected = subtotals.reduce((sum, row) => sum + parseAmount(readCost(row)), 0);
  if (expected === parsedTotal) return [];
  const diff = (parsedTotal - expected).toLocaleString();
  return [`${label}: 읽은 합계가 파일 소계와 ${diff}원 다릅니다.`];
}

const sumCost = (records: { totalCost: number }[]): number =>
  records.reduce((sum, record) => sum + record.totalCost, 0);

function toOutpatient(table: Table, row: Row): OutpatientPaymentSeoulOne | null {
  const chartNumber = parseChartNumber(table.get(row, "병록번호"));
  const visitDate = toDateString(table.get(row, "작업일"));
  if (!isValidChartNumber(chartNumber) || !visitDate) return null;
  return {
    chartNumber,
    visitDate,
    totalCost: parseAmount(table.get(row, "총액")),
    patientType: text(table.get(row, "환자구분")),
    department: text(table.get(row, "과코드")),
  };
}

function parseOutpatientFile(buffer: ArrayBuffer): ParsedFile<OutpatientPaymentSeoulOne> {
  const label = "외래 수납 내역";
  const table = openTable(buffer, ["작업일", "병록번호", "총액"], label);
  const rows = rowsInSection(table, "작업일", "당일수납");
  const records = rows
    .map((row) => toOutpatient(table, row))
    .filter((record): record is OutpatientPaymentSeoulOne => record !== null);
  const chart = (row: Row) => table.get(row, "병록번호");
  const cost = (row: Row) => table.get(row, "총액");
  return { records, warnings: subtotalWarnings(rows, chart, cost, sumCost(records), label) };
}

function toInpatient(table: Table, row: Row): InpatientSettlementSeoulOne | null {
  const chartNumber = parseChartNumber(table.get(row, "챠트번호"));
  const admissionDate = toDateString(table.get(row, "입원일자"));
  const accountingDate = toDateString(table.get(row, "회계일자"));
  const dischargeDate = toDateString(table.get(row, "퇴원일자")) ?? accountingDate;
  if (!isValidChartNumber(chartNumber) || !admissionDate || !dischargeDate) return null;
  return {
    chartNumber,
    admissionDate,
    dischargeDate,
    accountingDate: accountingDate ?? dischargeDate,
    days: parseAmount(table.get(row, "일수")),
    totalCost: parseAmount(table.get(row, "총진료비")),
    carriedOverCost: parseAmount(table.get(row, "외래이월")),
    patientType: text(table.get(row, "구분")),
    department: text(table.get(row, "과목")),
  };
}

function carriedOverWarnings(records: InpatientSettlementSeoulOne[]): string[] {
  const count = records.filter((record) => record.carriedOverCost !== 0).length;
  if (count === 0) return [];
  return [`외래이월 금액이 있는 입원 ${count}건: 외래 매출과 겹치는지 확인이 필요합니다.`];
}

function parseInpatientFile(buffer: ArrayBuffer): ParsedFile<InpatientSettlementSeoulOne> {
  const label = "입원수납 현황";
  const table = openTable(buffer, ["입원일자", "챠트번호", "총진료비", "퇴원일자"], label);
  const rows = rowsInSection(table, "입원일자", "퇴원환자");
  const records = rows
    .map((row) => toInpatient(table, row))
    .filter((record): record is InpatientSettlementSeoulOne => record !== null);
  const chart = (row: Row) => table.get(row, "챠트번호");
  const cost = (row: Row) => table.get(row, "총진료비");
  const mismatch = subtotalWarnings(rows, chart, cost, sumCost(records), label);
  return { records, warnings: [...mismatch, ...carriedOverWarnings(records)] };
}

// "초진(신)" = 신환, "초진" = 기존 환자의 새 진료, 그 외("재진", "물리치료/주사만") = 재진
function toVisitType(raw: Cell): ReceptionSeoulOne["visitType"] {
  const value = compact(raw);
  if (value.includes("(신)") || value.includes("신환")) return "신환";
  return value.includes("초진") ? "초진" : "재진";
}

function toAge(raw: Cell): number | null {
  const years = parseInt(text(raw), 10);
  return Number.isNaN(years) ? null : normalizeAge(years);
}

function toReception(table: Table, row: Row): ReceptionSeoulOne | null {
  const chartNumber = parseChartNumber(table.get(row, "병록번호"));
  const visitDate =
    toDateString(table.get(row, "회계일자")) ?? toDateString(table.get(row, "접수일자"));
  if (!isValidChartNumber(chartNumber) || !visitDate) return null;
  return {
    chartNumber,
    visitDate,
    age: toAge(table.get(row, "나이")),
    address: text(table.get(row, "주소")) || "N/D",
    visitType: toVisitType(table.get(row, "초재진")),
    motive: text(table.get(row, "내원동기")),
    path: text(table.get(row, "내원경로")),
  };
}

function parseReceptionFile(buffer: ArrayBuffer): ParsedFile<ReceptionSeoulOne> {
  const table = openTable(buffer, ["병록번호", "나이", "주소", "초재진"], "접수자 명부");
  const records = table.rows
    .map((row) => toReception(table, row))
    .filter((record): record is ReceptionSeoulOne => record !== null);
  return { records, warnings: [] };
}

// 파일별 결과를 그대로 돌려준다. 기간이 겹치는 파일의 중복 처리는 병합 단계에서 한다.
export const parseOutpatientsSeoulOne = (buffers: ArrayBuffer[]) =>
  buffers.map(parseOutpatientFile);
export const parseInpatientsSeoulOne = (buffers: ArrayBuffer[]) =>
  buffers.map(parseInpatientFile);
export const parseReceptionsSeoulOne = (buffers: ArrayBuffer[]) =>
  buffers.map(parseReceptionFile);
