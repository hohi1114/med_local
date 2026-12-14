import * as XLSX from "xlsx";
import { normalizeAge } from "../ExcelParser";
import { excelSerialToDate, calculateAge } from "../ExcelParser";

export interface DailyIncomeDentweb {
  chartNumber: number;
  visitDate: string;
  totalCost: number;
  route: string; //내원경로
  area: string; //진료내역
  doctor: string; // 담당의사
  firstDate: string; //최초내원
}

export interface PatientDataDentWeb {
  chartNumber: number;
  age: number | null;
  address: string;
}

// In src/services/fileProcessing.ts
export async function parseDaysFilesDentweb(
  fileBuffers: ArrayBuffer[]
): Promise<DailyIncomeDentweb[]> {
  let data: DailyIncomeDentweb[] = [];

  for (const buffer of fileBuffers) {
    const workbook = XLSX.read(buffer, { type: "array" });

    if (workbook.SheetNames.length < 2) {
      console.error("❌ No second sheet found in the file");
      continue; // Skip this file
    }

    // Process all sheets starting from the second one (index 1)
    for (
      let sheetIndex = 1;
      sheetIndex < workbook.SheetNames.length;
      sheetIndex++
    ) {
      const sheetName = workbook.SheetNames[sheetIndex];
      const worksheet = workbook.Sheets[sheetName];

      // Get all data including headers
      const jsonData = XLSX.utils.sheet_to_json<any>(worksheet, {
        header: 1,
        range: 0, // Start from the first row to get headers
      });

      if (jsonData.length < 2) {
        console.error(`❌ Sheet ${sheetName} has insufficient data`);
        continue;
      }

      // Get header row
      const headers = jsonData[0];

      // Find the index for each required column
      const chartNumberIndex = headers.findIndex(
        (col: any) => col === "차트번호"
      );
      const visitDateIndex = headers.findIndex((col: any) => col === "진료일");

      // For totalCost, check both possible column names
      const totalCostIndex1 = headers.findIndex(
        (col: any) => col === "총진료비"
      );
      const totalCostIndex2 = headers.findIndex(
        (col: any) => col === "진료금액"
      );

      const doctorIndex1 = headers.findIndex((col: any) => col === "담당의사");
      const doctorIndex2 = headers.findIndex((col: any) => col === "진료의사");

      const routeIndex = headers.findIndex((col: any) => col === "내원경로");

      const firstDateIndex = headers.findIndex(
        (col: any) => col === "최초내원"
      );

      const areaIndex = headers.findIndex((col: any) => col === "진료내역");

      // Determine which totalCost column to use (prioritize "총진료비" if both exist)
      const totalCostIndex =
        totalCostIndex1 !== -1 ? totalCostIndex1 : totalCostIndex2;

      // Determine which doctorc column to use
      const doctorIndex = doctorIndex1 !== -1 ? doctorIndex1 : doctorIndex2;

      // Check if all required columns were found
      if (
        chartNumberIndex === -1 ||
        visitDateIndex === -1 ||
        totalCostIndex === -1
      ) {
        console.error(`❌ Required columns not found in sheet ${sheetName}`);
        continue; // Skip this sheet
      }

      // Process data rows (skip the header row)
      for (let i = 1; i < jsonData.length; i++) {
        const row = jsonData[i];

        if (
          !row[chartNumberIndex] ||
          !row[visitDateIndex] ||
          !row[totalCostIndex]
        ) {
          continue;
        }

        // Process chartNumber - ensure it's a number
        const chartNumber = Number(row[chartNumberIndex]);
        if (isNaN(chartNumber)) {
          continue;
        }

        let visitDate = row[visitDateIndex];

        // ✅ Convert Excel serial date to string format
        if (typeof visitDate === "number") {
          visitDate = excelSerialToDate(visitDate);
        }

        const totalCost = Number(row[totalCostIndex]);
        if (isNaN(totalCost)) {
          continue;
        }

        const area =
          areaIndex !== -1 && row[areaIndex]
            ? String(row[areaIndex]).trim()
            : ""; //진료내역

        const doctor =
          doctorIndex !== -1 && row[doctorIndex]
            ? String(row[doctorIndex]).trim()
            : ""; //진료의사

        const route =
          routeIndex !== -1 && row[routeIndex]
            ? String(row[routeIndex]).trim()
            : ""; //내원경로

        let firstDate = "";

        if (row[firstDateIndex]) {
          let dateValue = row[firstDateIndex];

          if (typeof dateValue === "number") {
            // Use XLSX's built-in date conversion
            const excelDate = XLSX.SSF.parse_date_code(dateValue);
            firstDate = `${excelDate.y}-${String(excelDate.m).padStart(
              2,
              "0"
            )}-${String(excelDate.d).padStart(2, "0")}`;
          }

          if (typeof dateValue === "string") {
            firstDate = dateValue.replace(/\([^)]*\)$/, "").trim();
          }
        }

        data.push({
          chartNumber,
          visitDate,
          totalCost,
          area,
          doctor,
          route,
          firstDate,
        });
      }
    }
  }

  return data;
}

// 생년월일 셀 값을 "YYYY-MM-DD" 로 맞춘다.
// 지역별분포 파일은 날짜 셀(→ dateNF 로 YYYY-MM-DD), 내원경로분포 파일은 "19991008" 같은 8자리 문자열로 온다.
function normalizeBirthDate(value: any): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    // 8자리 숫자(19991008)로 들어온 경우
    if (value >= 19000101 && value <= 21001231) {
      const s = String(value);
      return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    }
    // 엑셀 날짜 시리얼
    const d = XLSX.SSF.parse_date_code(value);
    if (!d) return null;
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const str = String(value).trim();
  const digits = str.replace(/[^0-9]/g, "");
  if (/^\d{8}$/.test(digits)) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return str;
}

// 장소별 환자 파일: 덴트웹 「내원환자지역별분포」·「내원환자내원경로분포」 모두 받는다.
// 두 파일 다 첫 시트는 요약표, 둘째 시트부터 그룹(지역·내원경로)별 신환 명단이다.
// 예전에는 둘째 시트만 읽어서, 내원경로분포 파일이 올라오면 첫 경로(「직장, 집 근처」) 신환만 잡혔다(2026-12-14 하양오늘치과).
export async function parsePlaceFilesDentWeb(
  fileBuffers: ArrayBuffer[]
): Promise<PatientDataDentWeb[]> {
  const byChart = new Map<number, PatientDataDentWeb>();

  for (const buffer of fileBuffers) {
    const workbook = XLSX.read(buffer, {
      type: "array",
    });

    if (workbook.SheetNames.length < 2) {
      console.error("❌ No second sheet found in the file");
      continue; // Skip this file
    }

    for (
      let sheetIndex = 1;
      sheetIndex < workbook.SheetNames.length;
      sheetIndex++
    ) {
      const sheetName = workbook.SheetNames[sheetIndex];
      const worksheet = workbook.Sheets[sheetName];

      const jsonData = XLSX.utils.sheet_to_json<any>(worksheet, {
        header: 1,
        range: 0,
        raw: false,
        dateNF: "YYYY-MM-DD",
      });

      if (jsonData.length < 2) {
        continue; // 빈 그룹 시트(신환 0명)
      }

      // Get header row
      const headers = jsonData[0] || [];

      const chartNumberIndex = headers.findIndex(
        (col: any) => col === "차트번호"
      );
      const birthDateIndex = headers.findIndex(
        (col: any) => col === "생년월일"
      );
      const addressIndex = headers.findIndex((col: any) => col === "주소");

      if (
        chartNumberIndex === -1 ||
        birthDateIndex === -1 ||
        addressIndex === -1
      ) {
        console.error(`❌ Required columns not found in sheet ${sheetName}`);
        continue; // Skip this sheet
      }

      for (let i = 1; i < jsonData.length; i++) {
        const row = jsonData[i];

        // Skip rows where chart number is missing
        if (!row || !row[chartNumberIndex] || !row[birthDateIndex]) {
          continue;
        }

        const chartNumber = Number(row[chartNumberIndex]);
        if (isNaN(chartNumber)) {
          continue;
        }

        let age = NaN;
        const birthDate = normalizeBirthDate(row[birthDateIndex]);
        if (birthDate) {
          age = calculateAge(birthDate);
        }

        // Normalize age if it's a valid number
        const normalizedAge = !isNaN(age) ? normalizeAge(age) : 0;

        const address = row[addressIndex] || "N/D";

        if (!byChart.has(chartNumber)) {
          byChart.set(chartNumber, {
            chartNumber,
            age: normalizedAge,
            address: typeof address === "string" ? address : String(address),
          });
        }
      }
    }
  }
  return [...byChart.values()];
}
