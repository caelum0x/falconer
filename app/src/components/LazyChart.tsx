/** The chart and its library are fetched only when a page shows one. */
import {lazy, Suspense} from 'react';
import type {PriceChartProps} from './PriceChart';
import {Skeleton} from './bits';

const PriceChart = lazy(() => import('./PriceChart'));

export function LazyChart(props: PriceChartProps) {
  return (
    <Suspense fallback={<Skeleton height={props.height === 'card' ? 320 : 470} />}>
      <PriceChart {...props} />
    </Suspense>
  );
}
