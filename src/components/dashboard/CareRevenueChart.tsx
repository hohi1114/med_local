import { Column } from "@ant-design/plots";
import dayjs from "dayjs";
import { CareSplit } from "../../types/dashboard";

interface CareRevenueChartProps {
  costByDate: Record<string, number>;
  careSplit: CareSplit;
  height: number;
}

const CARE_COLORS = { 외래: "#92BFFF", 입원: "#0077C0" };

// 총매출(외래+입원)에서 입원분을 빼서 날짜별로 쌓을 데이터를 만든다.
function toStackedData(costByDate: Record<string, number>, careSplit: CareSplit) {
  return Object.keys(costByDate)
    .sort()
    .flatMap((date) => {
      const inpatient = careSplit.inpatient_cost_by_date[date] ?? 0;
      return [
        { date, kind: "외래", cost: costByDate[date] - inpatient },
        { date, kind: "입원", cost: inpatient }
      ];
    });
}

const CareRevenueChart = ({ costByDate, careSplit, height }: CareRevenueChartProps) => (
  <div style={{ width: "100%" }}>
    <Column
      data={toStackedData(costByDate, careSplit)}
      xField="date"
      yField="cost"
      colorField="kind"
      stack
      height={height}
      autoFit
      scale={{
        color: { domain: Object.keys(CARE_COLORS), range: Object.values(CARE_COLORS) }
      }}
      axis={{
        x: { labelFormatter: (date: string) => dayjs(date).format("MM/DD") },
        y: { labelFormatter: (cost: number) => `${cost / 1000}K` }
      }}
      tooltip={{
        channel: "y",
        valueFormatter: (cost: number) => `${cost.toLocaleString()} ₩`
      }}
    />
  </div>
);

export default CareRevenueChart;
