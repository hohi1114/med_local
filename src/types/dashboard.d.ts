type CostByDate = {
  [key: string]: number;
};

type AverageCostPerVisitByDate = {
  [key: string]: number;
};

type PatientCountByAgeGroup = {
  [key: string]: number;
};

type DiffRates = {
  total_visit_count: number;
  total_cost: number;
  chojin_rejin_visit_count: number;
  sinhwan_visit_count: number;
  average_cost_per_visit: number;
  average_cost_per_patient: number;
  total_patient_count: number;
};

export type Region = {
  region_name: string;
  visit_count: number;
  chojin_rejin_count: number;
  sinhwan_count: number;
  total_cost: number;
};

export type TopAgeGrowth = {
  age: number;
  change_percent: number;
};

export type AverageGrowth = {
  data_available: boolean;
  message?: string;
  avg_growth_total_cost?: number;
  avg_growth_sinhwan?: number;
  avg_growth_revisit?: number;
  top_age_growth: TopAgeGrowth[];
};

type TopRegion = Region[];

type DiffRate = number | null;

// 외래/입원을 나눠 보여주는 EMR(서울원)에서만 내려온다. 입원은 입원일 기준.
export interface CareSplit {
  outpatient: {
    total_cost: number;
    visit_count: number;
    sinhwan_visit_count: number;
    revisit_count: number;
    average_cost: number;
    diff_rates: Record<
      | "total_cost"
      | "visit_count"
      | "sinhwan_visit_count"
      | "revisit_count"
      | "average_cost",
      DiffRate
    >;
  };
  inpatient: {
    total_cost: number;
    admission_count: number;
    average_cost: number;
    average_days: number;
    diff_rates: Record<
      "total_cost" | "admission_count" | "average_cost" | "average_days",
      DiffRate
    >;
  };
  inpatient_cost_by_date: Record<string, number>;
  inpatient_count_by_date: Record<string, number>;
}

export interface DashBoard {
  care_split?: CareSplit;
  total_visit_count: number;
  total_cost: number;
  chojin_rejin_visit_count: number;
  sinhwan_visit_count: number;
  average_cost_per_visit: number;
  average_cost_per_patient: number;
  cost_by_date: CostByDate;
  average_cost_per_visit_by_date: AverageCostPerVisitByDate;
  sinhwan_cost_by_date: AverageCostPerVisitByDate;
  chojin_rejin_cost_by_date: AverageCostPerVisitByDate;
  sinhwan_patient_count_by_age?: Record<string, number>;
  sinhwan_patient_count_by_age_diff_rates?: Record<string, number | null>;
  patient_count_by_age_group: PatientCountByAgeGroup;
  visit_count_by_date: AverageCostPerVisitByDate;
  sinhwan_visit_count_by_date: AverageCostPerVisitByDate;
  chojin_rejin_visit_count_by_date: AverageCostPerVisitByDate;
  total_cost_by_day_of_week: AverageCostPerVisitByDate;
  sinhwan_visit_count_by_day_of_week: AverageCostPerVisitByDate;
  chojin_rejin_visit_count_by_day_of_week: AverageCostPerVisitByDate;
  diff_rates: DiffRates;
  average_growths: AverageGrowth;
  // vegas 계열 EMR에서만 내려온다 (비과세 매출 분리 보기용)
  total_non_taxable_cost?: number;
  prev_total_non_taxable_cost?: number;
  prev_total_cost?: number;
  non_taxable_cost_by_date?: CostByDate;
  non_taxable_cost_by_day_of_week?: AverageCostPerVisitByDate;
  non_taxable_sinhwan_cost_by_date?: AverageCostPerVisitByDate;
  non_taxable_chojin_rejin_cost_by_date?: AverageCostPerVisitByDate;
}
export type RangeDateMapKey = "1주일" | "1개월" | "3개월" | "1년";
