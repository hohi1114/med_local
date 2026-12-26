import { getLatLonForAddresses } from "./geolocation";
import { findMatchingRegion, parsePolygon } from "./geometry";
import {
  fetchRegionData,
  getMappingData,
  ProcessedPatientData,
} from "./locationProcessing";
import { CareKind, MergedDataSeoulOne, VisitDetailSeoulOne } from "./seoulOneMerge";

type ProgressCallback = (current: number, total: number) => void;
type Regions = Parameters<typeof findMatchingRegion>[2];

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface RegionSets {
  small: Regions;
  dong: Regions;
  gu: Regions;
}

export interface ProcessedPatientDataSeoulOne extends ProcessedPatientData {
  visitType: string;
  route: string;
  route1: string;
  visitDetail: VisitDetailSeoulOne;
}

export interface LocationPointSeoulOne {
  lat: number;
  lng: number;
  total_cost: number;
  visit_type: string;
  age: string;
  route: string;
  route1: string;
  kind: CareKind;
  discharge_date?: string; // 재업로드 시 같은 퇴원일 파일의 입원 지점만 교체하기 위한 값
}

export interface DateLocationGroupSeoulOne {
  date: string;
  patient_locations: LocationPointSeoulOne[];
}

async function applyChartMapping(
  records: MergedDataSeoulOne[],
  accessToken: string
): Promise<MergedDataSeoulOne[]> {
  const mapping = await getMappingData(accessToken);
  return records.map((record) => ({
    ...record,
    chartNumber: Number(mapping[record.chartNumber] ?? record.chartNumber),
  }));
}

// 같은 환자가 여러 번 나와도 주소 변환은 한 번만 한다.
async function geocodePatients(
  records: MergedDataSeoulOne[],
  onProgress?: ProgressCallback
): Promise<Map<number, Coordinates>> {
  const addresses = new Map(
    records.filter((r) => r.address !== "N/D").map((r) => [r.chartNumber, r.address])
  );
  const targets = [...addresses].map(([chartNumber, address]) => ({ chartNumber, address }));
  const coordinates = new Map<number, Coordinates>();
  for (const geo of await getLatLonForAddresses(targets, onProgress)) {
    const { chartNumber, latitude, longitude } = geo;
    if (latitude === null || longitude === null) continue;
    coordinates.set(chartNumber, { latitude, longitude });
  }
  return coordinates;
}

async function loadRegions(accessToken: string): Promise<RegionSets> {
  const data = await fetchRegionData(accessToken);
  const toRegions = (raw: { id: number; name: string; polygon: string }[]) =>
    raw.map(({ id, name, polygon }) => ({ id, name, coords: parsePolygon(polygon) }));
  return {
    small: toRegions(data.smallRegions),
    dong: toRegions(data.dongRegions),
    gu: toRegions(data.guRegions),
  };
}

function matchRegions(point: Coordinates | undefined, regions: RegionSets) {
  const match = (candidates: Regions) =>
    point ? findMatchingRegion(point.latitude, point.longitude, candidates) : null;
  return {
    small_region_id: match(regions.small),
    dong_region_id: match(regions.dong),
    gu_region_id: match(regions.gu),
  };
}

function toProcessedRecord(
  record: MergedDataSeoulOne,
  point: Coordinates | undefined,
  regions: RegionSets
): ProcessedPatientDataSeoulOne {
  return {
    chart_number: record.chartNumber,
    age: record.age,
    total_cost: record.totalCost,
    visit_date: record.visitDate,
    visitType: record.visitType,
    route: record.route,
    route1: record.route1,
    visitDetail: record.visitDetail,
    location_true: point !== undefined,
    ...matchRegions(point, regions),
  };
}

function toLocationPoint(
  record: MergedDataSeoulOne,
  point: Coordinates
): LocationPointSeoulOne {
  return {
    lat: point.latitude,
    lng: point.longitude,
    total_cost: record.totalCost,
    visit_type: record.visitType,
    age: String(record.age),
    route: record.route,
    route1: record.route1,
    kind: record.visitDetail.kind,
    discharge_date: record.visitDetail.dischargeDate,
  };
}

function groupLocationsByDate(
  records: MergedDataSeoulOne[],
  coordinates: Map<number, Coordinates>
): DateLocationGroupSeoulOne[] {
  const byDate = new Map<string, LocationPointSeoulOne[]>();
  for (const record of records) {
    const point = coordinates.get(record.chartNumber);
    if (!point) continue;
    const points = byDate.get(record.visitDate) ?? [];
    byDate.set(record.visitDate, [...points, toLocationPoint(record, point)]);
  }
  return [...byDate].map(([date, patient_locations]) => ({ date, patient_locations }));
}

export async function processDataLocallySeoulOne(
  records: MergedDataSeoulOne[],
  accessToken: string,
  onProgress?: ProgressCallback
) {
  const mapped = await applyChartMapping(records, accessToken);
  const coordinates = await geocodePatients(mapped, onProgress);
  const regions = await loadRegions(accessToken);
  return {
    patient_records: mapped.map((record) =>
      toProcessedRecord(record, coordinates.get(record.chartNumber), regions)
    ),
    date_location_groups: groupLocationsByDate(mapped, coordinates),
  };
}
