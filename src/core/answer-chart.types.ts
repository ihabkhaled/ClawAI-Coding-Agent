export type AnswerChartType = 'bar' | 'donut' | 'hbar' | 'line';

export interface AnswerChartPoint {
  readonly label: string;
  readonly value: number;
}

export interface AnswerChart {
  readonly chartType: AnswerChartType;
  readonly title?: string | undefined;
  readonly unit?: string | undefined;
  readonly note?: string | undefined;
  readonly series: readonly AnswerChartPoint[];
}
