import styled from "styled-components";
import { CareSplit } from "../../types/dashboard";
import DashboardStats from "./DashboardStats";

interface CareSplitSectionProps {
  data: CareSplit;
  totalCost: number;
  totalCostDiffRate: number | null;
  buttonType: string | null;
}

const toShare = (cost: number, total: number) =>
  Math.round((cost / total) * 100);

// 외래와 입원은 건당 금액 차이가 커서 합친 평균 대신 나눠서 보여준다.
const CareSplitSection = ({
  data,
  totalCost,
  totalCostDiffRate,
  buttonType
}: CareSplitSectionProps) => {
  const { outpatient, inpatient } = data;
  const outpatientShare = toShare(outpatient.total_cost, totalCost);

  return (
    <>
      <GroupTitle>
        전체
        {totalCost > 0 && (
          <GroupNote>
            외래 {outpatientShare}% · 입원 {100 - outpatientShare}%
          </GroupNote>
        )}
      </GroupTitle>
      <CardGrid>
        <DashboardStats
          title="누적 매출"
          value={totalCost}
          diffRate={totalCostDiffRate}
          buttonType={buttonType}
        />
        <DashboardStats
          title="외래 매출"
          value={outpatient.total_cost}
          diffRate={outpatient.diff_rates.total_cost}
          buttonType={buttonType}
        />
        <DashboardStats
          title="입원 매출"
          value={inpatient.total_cost}
          diffRate={inpatient.diff_rates.total_cost}
          buttonType={buttonType}
        />
      </CardGrid>

      <GroupTitle>외래</GroupTitle>
      <CardGrid>
        <DashboardStats
          title="외래 방문 수"
          value={outpatient.visit_count}
          diffRate={outpatient.diff_rates.visit_count}
          buttonType={buttonType}
          currencySymbol="명"
        />
        <DashboardStats
          title="신규 환자 수"
          value={outpatient.sinhwan_visit_count}
          diffRate={outpatient.diff_rates.sinhwan_visit_count}
          buttonType={buttonType}
          currencySymbol="명"
        />
        <DashboardStats
          title="재방문 환자 수"
          value={outpatient.revisit_count}
          diffRate={outpatient.diff_rates.revisit_count}
          buttonType={buttonType}
          currencySymbol="명"
        />
        <DashboardStats
          title="방문당 평균 매출"
          value={outpatient.average_cost}
          diffRate={outpatient.diff_rates.average_cost}
          buttonType={buttonType}
        />
      </CardGrid>

      <GroupTitle>
        입원
        <GroupNote>
          입원일 기준입니다. 최근 입원 매출은 퇴원 후 반영됩니다.
        </GroupNote>
      </GroupTitle>
      <CardGrid>
        <DashboardStats
          title="입원 건수 (퇴원 완료)"
          value={inpatient.admission_count}
          diffRate={inpatient.diff_rates.admission_count}
          buttonType={buttonType}
          currencySymbol="건"
        />
        <DashboardStats
          title="입원 1건당 평균 매출"
          value={inpatient.average_cost}
          diffRate={inpatient.diff_rates.average_cost}
          buttonType={buttonType}
        />
        <DashboardStats
          title="평균 입원일수"
          value={inpatient.average_days}
          diffRate={inpatient.diff_rates.average_days}
          buttonType={buttonType}
          currencySymbol="일"
        />
      </CardGrid>
    </>
  );
};

export default CareSplitSection;

const CardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  column-gap: 1rem;
  padding: 0.5rem;
`;

const GroupTitle = styled.div`
  font-size: 1.3rem;
  font-weight: 700;
  padding: 1rem 0.5rem 0.2rem;
`;

const GroupNote = styled.span`
  margin-left: 0.8rem;
  font-size: 0.95rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.gray05};
`;
