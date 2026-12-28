import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

import type { DailyStatPoint, DownlinePeriod } from '@/services/homeApi';
import { colors, fonts, radius, shadows, spacing } from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

export const DASHBOARD_PERIOD_OPTIONS: readonly {
  value: DownlinePeriod;
  label: string;
}[] = [
  { value: '1day', label: '1 Day' },
  { value: '7days', label: '7 Days' },
  { value: '15days', label: '15 Days' },
  { value: 'month', label: '30 Days' },
  { value: 'alltime', label: 'All Time' },
];

export function getEarningsPeriodTitle(period: DownlinePeriod): string {
  switch (period) {
    case '1day':
      return 'Today Earning Breakdown';
    case '7days':
      return 'Last 7 Days Earning Breakdown';
    case '15days':
      return 'Last 15 Days Earning Breakdown';
    case 'month':
      return 'Last 30 Days Earning Breakdown';
    case 'alltime':
      return 'All Time Earning Breakdown';
    default:
      return 'Last 30 Days Earning Breakdown';
  }
}

export function getEarningsPeriodShortLabel(period: DownlinePeriod): string {
  switch (period) {
    case '1day':
      return 'Today';
    case '7days':
      return 'Last 7 Days';
    case '15days':
      return 'Last 15 Days';
    case 'month':
      return 'Last 30 Days';
    case 'alltime':
      return 'All Time';
    default:
      return 'Last 30 Days';
  }
}

function formatShortDate(rawDate: string): string {
  if (!rawDate) {
    return '';
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return rawDate.slice(0, 6);
  }
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function formatMonthLabel(rawDate: string, includeYear = false): string {
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return rawDate.slice(0, 3);
  }
  const month = parsed.toLocaleDateString('en-IN', {
    month: 'short',
    timeZone: 'UTC',
  });
  if (!includeYear) {
    return month;
  }
  const yr = String(parsed.getUTCFullYear()).slice(-2);
  return `${month} '${yr}`;
}

function formatCompactCurrency(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10000000) {
    return `₹${(value / 10000000).toFixed(1)}Cr`;
  }
  if (abs >= 100000) {
    return `₹${(value / 100000).toFixed(1)}L`;
  }
  if (abs >= 1000) {
    const k = value / 1000;
    return `₹${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `₹${Math.round(value)}`;
}

function computeNiceIntegerScale(maxVal: number): { max: number; ticks: number[] } {
  if (maxVal <= 0) {
    return { max: 4, ticks: [0, 1, 2, 3, 4] };
  }
  if (maxVal <= 4) {
    const max = Math.max(4, Math.ceil(maxVal));
    return { max, ticks: Array.from({ length: max + 1 }, (_, i) => i) };
  }
  const targetSteps = 4;
  const rawStep = maxVal / targetSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let step: number;
  if (normalized <= 1) step = 1 * magnitude;
  else if (normalized <= 2) step = 2 * magnitude;
  else if (normalized <= 2.5) step = Math.ceil(2.5 * magnitude);
  else if (normalized <= 5) step = 5 * magnitude;
  else step = 10 * magnitude;
  step = Math.max(1, Math.round(step));
  const max = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) {
    ticks.push(v);
  }
  return { max, ticks };
}

function computeNiceCurrencyScale(maxVal: number): { max: number; ticks: number[] } {
  if (maxVal <= 0) {
    return { max: 1000, ticks: [0, 250, 500, 750, 1000] };
  }
  const targetSteps = 4;
  const rawStep = maxVal / targetSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let niceFactor: number;
  if (normalized <= 1) niceFactor = 1;
  else if (normalized <= 2) niceFactor = 2;
  else if (normalized <= 2.5) niceFactor = 2.5;
  else if (normalized <= 5) niceFactor = 5;
  else niceFactor = 10;
  const step = Math.max(1, niceFactor * magnitude);
  const max = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let i = 0; i <= 4; i++) {
    const val = (max / 4) * i;
    ticks.push(val);
  }
  return { max, ticks };
}

/**
 * Generates an SVG path for a bar with rounded top corners and flat bottom.
 */
function buildTopRoundedBarPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): string {
  if (h <= 0 || w <= 0) {
    return '';
  }
  const radiusVal = Math.min(r, w / 2, h);
  const bottom = y + h;
  return [
    `M ${x.toFixed(1)} ${bottom.toFixed(1)}`,
    `L ${x.toFixed(1)} ${(y + radiusVal).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + radiusVal).toFixed(1)} ${y.toFixed(1)}`,
    `L ${(x + w - radiusVal).toFixed(1)} ${y.toFixed(1)}`,
    `Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + radiusVal).toFixed(1)}`,
    `L ${(x + w).toFixed(1)} ${bottom.toFixed(1)}`,
    'Z',
  ].join(' ');
}

/**
 * Generates a smooth monotone-like cubic Bezier SVG path clamped to baselineY
 * so curves never dip below zero.
 */
function buildSmoothLinePath(
  points: { x: number; y: number }[],
  baselineY: number,
  topY: number,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  const clampY = (y: number) => Math.max(topY, Math.min(baselineY, y));
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const tension = 0.28;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = clampY(p1.y + (p2.y - p0.y) * tension);
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = clampY(p2.y - (p3.y - p1.y) * tension);

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function bucketDailyStats(data: DailyStatPoint[]): {
  label: string;
  accessibilityDate: string;
  direct: number;
  indirect: number;
  total: number;
}[] {
  if (data.length <= 31) {
    return data.map((point) => {
      const direct = Math.max(0, point.directCount || 0);
      const indirect = Math.max(0, point.indirectCount || 0);
      const total = Math.max(point.count || 0, direct + indirect);
      const formatted = formatShortDate(point.date);
      return {
        label: data.length <= 7 ? formatted : formatted.split(' ')[0] || formatted,
        accessibilityDate: formatted || point.date,
        direct,
        indirect,
        total,
      };
    });
  }

  const buckets = new Map<
    string,
    { label: string; accessibilityDate: string; direct: number; indirect: number; total: number }
  >();
  for (const point of data) {
    const parsed = new Date(point.date);
    const key = Number.isNaN(parsed.getTime())
      ? point.date.slice(0, 7)
      : `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`;
    const existing = buckets.get(key) ?? {
      label: formatMonthLabel(point.date, true),
      accessibilityDate: Number.isNaN(parsed.getTime())
        ? key
        : parsed.toLocaleDateString('en-IN', {
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          }),
      direct: 0,
      indirect: 0,
      total: 0,
    };
    const direct = Math.max(0, point.directCount || 0);
    const indirect = Math.max(0, point.indirectCount || 0);
    existing.direct += direct;
    existing.indirect += indirect;
    existing.total += Math.max(point.count || 0, direct + indirect);
    buckets.set(key, existing);
  }
  return Array.from(buckets.values());
}

export function PeriodChipRow({
  label,
  value,
  onChange,
  activeColor = colors.brand.solid,
}: {
  label?: string;
  value: DownlinePeriod;
  onChange: (next: DownlinePeriod) => void;
  activeColor?: string;
}): React.ReactElement {
  return (
    <View style={styles.periodBlock}>
      {label ? <Text style={styles.periodGroupLabel}>{label}</Text> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.periodTrack}
      >
        {DASHBOARD_PERIOD_OPTIONS.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                if (!active) {
                  void tapLight();
                  onChange(option.value);
                }
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${label ? `${label}: ` : ''}${option.label}`}
              style={({ pressed }) => [
                styles.periodChip,
                active && [
                  styles.periodChipActive,
                  { backgroundColor: activeColor, borderColor: activeColor },
                ],
                pressed && !active && styles.periodChipPressed,
              ]}
            >
              <Text
                style={[
                  styles.periodChipText,
                  active && styles.periodChipTextActive,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function GroupedBarChart({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor,
  secondaryColor,
  emptyLabel,
}: {
  data: DailyStatPoint[];
  primaryLabel: string;
  secondaryLabel: string;
  primaryColor: string;
  secondaryColor: string;
  emptyLabel: string;
}): React.ReactElement {
  const [containerWidth, setContainerWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const buckets = useMemo(() => bucketDailyStats(data), [data]);

  const activeBuckets = useMemo(() => {
    if (buckets.length > 0) {
      return buckets;
    }
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - (6 - i));
      const iso = d.toISOString().slice(0, 10);
      const formatted = formatShortDate(iso);
      return {
        label: formatted,
        accessibilityDate: formatted,
        direct: 0,
        indirect: 0,
        total: 0,
      };
    });
  }, [buckets]);

  const totalCount = useMemo(
    () => activeBuckets.reduce((sum, item) => sum + item.total, 0),
    [activeBuckets],
  );
  const rawMax = useMemo(
    () =>
      Math.max(
        0,
        ...activeBuckets.map((item) => Math.max(item.direct, item.indirect)),
      ),
    [activeBuckets],
  );

  const { max: yMax, ticks: yTicks } = useMemo(
    () => computeNiceIntegerScale(rawMax),
    [rawMax],
  );

  const handleLayout = (event: LayoutChangeEvent): void => {
    const nextWidth = Math.floor(event.nativeEvent.layout.width);
    if (nextWidth > 0 && Math.abs(nextWidth - containerWidth) > 1) {
      setContainerWidth(nextWidth);
    }
  };

  const isAllZero = totalCount === 0;
  const CHART_HEIGHT = 210;
  const PAD_LEFT = 32;
  const PAD_RIGHT = 12;
  const PAD_TOP = 18;
  const PAD_BOTTOM = 30;
  const svgWidth = containerWidth > 0 ? containerWidth : 340;
  const plotWidth = Math.max(120, svgWidth - PAD_LEFT - PAD_RIGHT);
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const baselineY = PAD_TOP + plotHeight;

  const slotCount = activeBuckets.length;
  const slotWidth = plotWidth / Math.max(1, slotCount);
  const barGap = slotCount > 15 ? 1.5 : 4;
  const maxBarW = slotCount <= 7 ? 24 : slotCount <= 15 ? 14 : 9;
  const groupMaxW = Math.max(6, slotWidth * 0.68);
  const barWidth = Math.max(
    3,
    Math.min(maxBarW, (groupMaxW - barGap) / 2),
  );
  const totalGroupW = barWidth * 2 + barGap;
  const barRadius = Math.min(5, barWidth / 2);

  const labelStep =
    slotCount <= 7
      ? 1
      : slotCount <= 12
        ? 2
        : Math.max(1, Math.ceil(slotCount / 7));

  const gradIdPrimary = `barGradP-${primaryColor.replace('#', '')}`;
  const gradIdSecondary = `barGradS-${secondaryColor.replace('#', '')}`;

  const safeSelected =
    selectedIndex !== null && selectedIndex < activeBuckets.length
      ? activeBuckets[selectedIndex]
      : null;

  return (
    <View style={styles.chartWrap} onLayout={handleLayout}>
      {/* Top Legend (Chart.js style) */}
      <View style={styles.legendRow}>
        <View style={styles.legendPill}>
          <View style={[styles.legendSwatch, { backgroundColor: primaryColor }]} />
          <Text style={styles.legendText}>{primaryLabel}</Text>
        </View>
        <View style={styles.legendPill}>
          <View style={[styles.legendSwatch, { backgroundColor: secondaryColor }]} />
          <Text style={styles.legendText}>{secondaryLabel}</Text>
        </View>
      </View>

      {/* Interactive Selection Readout */}
      {safeSelected ? (
        <View style={styles.tooltipBanner}>
          <Text style={styles.tooltipDate}>{safeSelected.accessibilityDate}</Text>
          <View style={styles.tooltipStats}>
            <Text style={[styles.tooltipItem, { color: primaryColor }]}>
              {safeSelected.direct} direct
            </Text>
            <Text style={styles.tooltipDot}>·</Text>
            <Text style={[styles.tooltipItem, { color: secondaryColor }]}>
              {safeSelected.indirect} indirect
            </Text>
            <Text style={styles.tooltipDot}>·</Text>
            <Text style={styles.tooltipTotal}>
              {safeSelected.total} total
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.chartSurface}>
        {containerWidth > 0 ? (
          <Svg width={svgWidth} height={CHART_HEIGHT}>
            <Defs>
              <LinearGradient id={gradIdPrimary} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={primaryColor} stopOpacity={1} />
                <Stop offset="1" stopColor={primaryColor} stopOpacity={0.78} />
              </LinearGradient>
              <LinearGradient id={gradIdSecondary} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={secondaryColor} stopOpacity={1} />
                <Stop offset="1" stopColor={secondaryColor} stopOpacity={0.78} />
              </LinearGradient>
            </Defs>

            {/* Horizontal gridlines & Y-axis labels */}
            {yTicks.map((tickVal) => {
              const y = baselineY - (tickVal / yMax) * plotHeight;
              const isZero = tickVal === 0;
              return (
                <React.Fragment key={tickVal}>
                  <Line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={svgWidth - PAD_RIGHT}
                    y2={y}
                    stroke={isZero ? colors.slate[300] : colors.slate[200]}
                    strokeDasharray={isZero ? undefined : '4 4'}
                    strokeWidth={isZero ? 1.2 : 1}
                  />
                  <SvgText
                    x={PAD_LEFT - 7}
                    y={y + 4}
                    fill={colors.slate[500]}
                    fontSize={10}
                    fontWeight="500"
                    textAnchor="end"
                  >
                    {String(tickVal)}
                  </SvgText>
                </React.Fragment>
              );
            })}

            {/* Bars */}
            {activeBuckets.map((bucket, idx) => {
              const slotX = PAD_LEFT + idx * slotWidth;
              const groupX = slotX + (slotWidth - totalGroupW) / 2;
              const directH =
                bucket.direct > 0
                  ? Math.max(4, (bucket.direct / yMax) * plotHeight)
                  : 0;
              const indirectH =
                bucket.indirect > 0
                  ? Math.max(4, (bucket.indirect / yMax) * plotHeight)
                  : 0;
              const directY = baselineY - directH;
              const indirectY = baselineY - indirectH;
              const isSelected = selectedIndex === idx;
              const showLabel =
                idx === 0 ||
                idx === slotCount - 1 ||
                idx % labelStep === 0;

              return (
                <React.Fragment key={`${bucket.accessibilityDate}-${idx}`}>
                  {isSelected ? (
                    <Rect
                      x={slotX + 1}
                      y={PAD_TOP}
                      width={Math.max(4, slotWidth - 2)}
                      height={plotHeight}
                      rx={6}
                      fill={colors.slate[100]}
                      opacity={0.9}
                    />
                  ) : null}

                  {/* Primary bar */}
                  {directH > 0 ? (
                    <>
                      <Path
                        d={buildTopRoundedBarPath(
                          groupX,
                          directY,
                          barWidth,
                          directH,
                          barRadius,
                        )}
                        fill={`url(#${gradIdPrimary})`}
                      />
                      {slotCount <= 12 ? (
                        <SvgText
                          x={groupX + barWidth / 2}
                          y={directY - 4}
                          fill={colors.slate[600]}
                          fontSize={9}
                          fontWeight="600"
                          textAnchor="middle"
                        >
                          {String(bucket.direct)}
                        </SvgText>
                      ) : null}
                    </>
                  ) : (
                    <Rect
                      x={groupX}
                      y={baselineY - 2}
                      width={barWidth}
                      height={2}
                      rx={1}
                      fill={colors.slate[200]}
                    />
                  )}

                  {/* Secondary bar */}
                  {indirectH > 0 ? (
                    <>
                      <Path
                        d={buildTopRoundedBarPath(
                          groupX + barWidth + barGap,
                          indirectY,
                          barWidth,
                          indirectH,
                          barRadius,
                        )}
                        fill={`url(#${gradIdSecondary})`}
                      />
                      {slotCount <= 12 ? (
                        <SvgText
                          x={groupX + barWidth + barGap + barWidth / 2}
                          y={indirectY - 4}
                          fill={colors.slate[600]}
                          fontSize={9}
                          fontWeight="600"
                          textAnchor="middle"
                        >
                          {String(bucket.indirect)}
                        </SvgText>
                      ) : null}
                    </>
                  ) : (
                    <Rect
                      x={groupX + barWidth + barGap}
                      y={baselineY - 2}
                      width={barWidth}
                      height={2}
                      rx={1}
                      fill={colors.slate[200]}
                    />
                  )}

                  {/* X-axis label */}
                  {showLabel ? (
                    <SvgText
                      x={slotX + slotWidth / 2}
                      y={CHART_HEIGHT - 8}
                      fill={isSelected ? colors.slate[900] : colors.slate[500]}
                      fontSize={10}
                      fontWeight={isSelected ? '700' : '500'}
                      textAnchor="middle"
                    >
                      {bucket.label}
                    </SvgText>
                  ) : null}

                  {/* Invisible tap target */}
                  <Rect
                    x={slotX}
                    y={PAD_TOP}
                    width={slotWidth}
                    height={plotHeight + PAD_BOTTOM}
                    fill="transparent"
                    onPress={() =>
                      setSelectedIndex((prev) => (prev === idx ? null : idx))
                    }
                  />
                </React.Fragment>
              );
            })}
          </Svg>
        ) : (
          <View style={{ height: CHART_HEIGHT }} />
        )}
      </View>

      {isAllZero ? (
        <Text style={styles.zeroNote}>{emptyLabel}</Text>
      ) : (
        <Text style={styles.tapHint}>Tap a date column to inspect exact counts</Text>
      )}
    </View>
  );
}

export interface EarningChartSeriesPoint {
  date: string;
  label: string;
  active: number;
  passive: number;
}

export function EarningLineChart({
  series,
  emptyLabel,
}: {
  series: EarningChartSeriesPoint[];
  emptyLabel: string;
}): React.ReactElement {
  const [containerWidth, setContainerWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const displaySeries = useMemo(() => {
    if (series.length <= 31) {
      return series;
    }
    const buckets = new Map<string, EarningChartSeriesPoint>();
    for (const point of series) {
      const parsed = new Date(point.date);
      const key = Number.isNaN(parsed.getTime())
        ? point.date.slice(0, 7)
        : `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`;
      const existing = buckets.get(key) ?? {
        date: point.date,
        label: Number.isNaN(parsed.getTime())
          ? point.label
          : formatMonthLabel(point.date, true),
        active: 0,
        passive: 0,
      };
      existing.active += point.active;
      existing.passive += point.passive;
      buckets.set(key, existing);
    }
    return Array.from(buckets.values());
  }, [series]);

  const activeSeries: EarningChartSeriesPoint[] = useMemo(() => {
    if (displaySeries.length > 0) {
      return displaySeries;
    }
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return {
        date: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        }),
        active: 0,
        passive: 0,
      };
    });
  }, [displaySeries]);

  const rawMax = useMemo(() => {
    let max = 0;
    for (const point of activeSeries) {
      if (point.active > max) max = point.active;
      if (point.passive > max) max = point.passive;
    }
    return max;
  }, [activeSeries]);

  const { max: yMax, ticks: yTicks } = useMemo(
    () => computeNiceCurrencyScale(rawMax),
    [rawMax],
  );

  const handleLayout = (event: LayoutChangeEvent): void => {
    const nextWidth = Math.floor(event.nativeEvent.layout.width);
    if (nextWidth > 0 && Math.abs(nextWidth - containerWidth) > 1) {
      setContainerWidth(nextWidth);
    }
  };

  const isAllZero = rawMax <= 0;
  const CHART_HEIGHT = 216;
  const PAD_LEFT = 48;
  const PAD_RIGHT = 14;
  const PAD_TOP = 18;
  const PAD_BOTTOM = 30;
  const svgWidth = containerWidth > 0 ? containerWidth : 340;
  const plotWidth = Math.max(120, svgWidth - PAD_LEFT - PAD_RIGHT);
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const baselineY = PAD_TOP + plotHeight;

  const getX = (index: number): number => {
    if (activeSeries.length === 1) {
      return PAD_LEFT + plotWidth / 2;
    }
    return PAD_LEFT + (index / (activeSeries.length - 1)) * plotWidth;
  };

  const getY = (val: number): number =>
    baselineY - (Math.max(0, val) / yMax) * plotHeight;

  const activePoints = activeSeries.map((pt, i) => ({
    x: getX(i),
    y: getY(pt.active),
    value: pt.active,
  }));
  const passivePoints = activeSeries.map((pt, i) => ({
    x: getX(i),
    y: getY(pt.passive),
    value: pt.passive,
  }));

  const activeLine = buildSmoothLinePath(activePoints, baselineY, PAD_TOP);
  const passiveLine = buildSmoothLinePath(passivePoints, baselineY, PAD_TOP);

  const buildSmoothArea = (
    linePath: string,
    pts: { x: number; y: number }[],
  ): string => {
    if (!linePath || pts.length === 0) return '';
    if (pts.length === 1) {
      return `M ${(pts[0].x - 16).toFixed(1)} ${baselineY} L ${(pts[0].x - 16).toFixed(1)} ${pts[0].y.toFixed(1)} L ${(pts[0].x + 16).toFixed(1)} ${pts[0].y.toFixed(1)} L ${(pts[0].x + 16).toFixed(1)} ${baselineY} Z`;
    }
    const last = pts[pts.length - 1];
    const first = pts[0];
    return `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
  };

  const activeArea = buildSmoothArea(activeLine, activePoints);
  const passiveArea = buildSmoothArea(passiveLine, passivePoints);

  const labelStep =
    activeSeries.length <= 7
      ? 1
      : Math.max(1, Math.ceil(activeSeries.length / 6));
  const xLabelIndices = activeSeries
    .map((_, idx) => idx)
    .filter(
      (idx) =>
        idx === 0 ||
        idx === activeSeries.length - 1 ||
        idx % labelStep === 0,
    );

  const safeSelected =
    selectedIndex !== null && selectedIndex < activeSeries.length
      ? activeSeries[selectedIndex]
      : null;

  const hitWidth =
    activeSeries.length > 1 ? plotWidth / (activeSeries.length - 1) : plotWidth;

  return (
    <View style={styles.chartWrap} onLayout={handleLayout}>
      {/* Top Legend (Chart.js style) */}
      <View style={styles.legendRow}>
        <View style={styles.legendPill}>
          <View style={[styles.legendLineSwatch, { backgroundColor: '#2563EB' }]} />
          <Text style={styles.legendText}>Active Income</Text>
        </View>
        <View style={styles.legendPill}>
          <View style={[styles.legendLineSwatch, { backgroundColor: '#059669' }]} />
          <Text style={styles.legendText}>Passive Income</Text>
        </View>
      </View>

      {/* Interactive Selection Readout */}
      {safeSelected ? (
        <View style={styles.tooltipBanner}>
          <Text style={styles.tooltipDate}>{safeSelected.label}</Text>
          <View style={styles.tooltipStats}>
            <Text style={[styles.tooltipItem, { color: '#2563EB' }]}>
              Active {formatMoney(safeSelected.active)}
            </Text>
            <Text style={styles.tooltipDot}>·</Text>
            <Text style={[styles.tooltipItem, { color: '#059669' }]}>
              Passive {formatMoney(safeSelected.passive)}
            </Text>
            <Text style={styles.tooltipDot}>·</Text>
            <Text style={styles.tooltipTotal}>
              Total {formatMoney(safeSelected.active + safeSelected.passive)}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.chartSurface}>
        {containerWidth > 0 ? (
          <Svg width={svgWidth} height={CHART_HEIGHT}>
            <Defs>
              <LinearGradient id="activeAreaGradV2" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#3B82F6" stopOpacity={0.28} />
                <Stop offset="1" stopColor="#3B82F6" stopOpacity={0.01} />
              </LinearGradient>
              <LinearGradient id="passiveAreaGradV2" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#10B981" stopOpacity={0.28} />
                <Stop offset="1" stopColor="#10B981" stopOpacity={0.01} />
              </LinearGradient>
            </Defs>

            {/* Horizontal gridlines & Y-axis labels */}
            {yTicks.map((tickVal, idx) => {
              const y = baselineY - (tickVal / yMax) * plotHeight;
              const isZero = idx === 0;
              return (
                <React.Fragment key={idx}>
                  <Line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={svgWidth - PAD_RIGHT}
                    y2={y}
                    stroke={isZero ? colors.slate[300] : colors.slate[200]}
                    strokeDasharray={isZero ? undefined : '4 4'}
                    strokeWidth={isZero ? 1.2 : 1}
                  />
                  <SvgText
                    x={PAD_LEFT - 7}
                    y={y + 4}
                    fill={colors.slate[500]}
                    fontSize={10}
                    fontWeight="500"
                    textAnchor="end"
                  >
                    {formatCompactCurrency(tickVal)}
                  </SvgText>
                </React.Fragment>
              );
            })}

            {/* Selected vertical crosshair */}
            {selectedIndex !== null && selectedIndex < activeSeries.length ? (
              <Line
                x1={getX(selectedIndex)}
                y1={PAD_TOP}
                x2={getX(selectedIndex)}
                y2={baselineY}
                stroke={colors.slate[300]}
                strokeDasharray="3 3"
                strokeWidth={1.2}
              />
            ) : null}

            {/* Gradient area fills */}
            {!isAllZero && passiveArea ? (
              <Path d={passiveArea} fill="url(#passiveAreaGradV2)" />
            ) : null}
            {!isAllZero && activeArea ? (
              <Path d={activeArea} fill="url(#activeAreaGradV2)" />
            ) : null}

            {/* Smooth curves */}
            {passiveLine ? (
              <Path
                d={passiveLine}
                fill="none"
                stroke="#10B981"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            {activeLine ? (
              <Path
                d={activeLine}
                fill="none"
                stroke="#3B82F6"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}

            {/* Data point markers */}
            {passivePoints.map((pt, idx) => {
              const isSelected = selectedIndex === idx;
              const showDot =
                isSelected || activeSeries.length <= 12 || pt.value > 0;
              if (!showDot) return null;
              return (
                <Circle
                  key={`p-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5 : activeSeries.length <= 12 ? 3.5 : 3}
                  fill="#10B981"
                  stroke={colors.white}
                  strokeWidth={2}
                />
              );
            })}
            {activePoints.map((pt, idx) => {
              const isSelected = selectedIndex === idx;
              const showDot =
                isSelected || activeSeries.length <= 12 || pt.value > 0;
              if (!showDot) return null;
              return (
                <Circle
                  key={`a-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5 : activeSeries.length <= 12 ? 3.5 : 3}
                  fill="#3B82F6"
                  stroke={colors.white}
                  strokeWidth={2}
                />
              );
            })}

            {/* X-axis labels */}
            {xLabelIndices.map((idx) => {
              const isSelected = selectedIndex === idx;
              return (
                <SvgText
                  key={`xl-${idx}`}
                  x={getX(idx)}
                  y={CHART_HEIGHT - 8}
                  fill={isSelected ? colors.slate[900] : colors.slate[500]}
                  fontSize={10}
                  fontWeight={isSelected ? '700' : '500'}
                  textAnchor={
                    idx === 0 && activeSeries.length > 1
                      ? 'start'
                      : idx === activeSeries.length - 1 && activeSeries.length > 1
                        ? 'end'
                        : 'middle'
                  }
                >
                  {activeSeries[idx]?.label ?? ''}
                </SvgText>
              );
            })}

            {/* Interactive tap hit targets */}
            {activeSeries.map((pt, idx) => (
              <Rect
                key={`hit-${idx}`}
                x={Math.max(PAD_LEFT - 6, getX(idx) - hitWidth / 2)}
                y={PAD_TOP}
                width={hitWidth}
                height={plotHeight + PAD_BOTTOM}
                fill="transparent"
                onPress={() =>
                  setSelectedIndex((prev) => (prev === idx ? null : idx))
                }
              />
            ))}
          </Svg>
        ) : (
          <View style={{ height: CHART_HEIGHT }} />
        )}
      </View>

      {isAllZero ? (
        <Text style={styles.zeroNote}>{emptyLabel}</Text>
      ) : (
        <Text style={styles.tapHint}>Tap any date to inspect earnings</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  periodBlock: {
    gap: spacing.xs + 2,
  },
  periodGroupLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.secondary,
  },
  periodTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  periodChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.slate[200],
  },
  periodChipActive: {
    ...shadows.subtle,
  },
  periodChipPressed: {
    backgroundColor: colors.slate[200],
  },
  periodChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.slate[600],
  },
  periodChipTextActive: {
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  chartWrap: {
    width: '100%',
    gap: spacing.sm + 2,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm + 2,
  },
  legendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.slate[50],
    borderWidth: 1,
    borderColor: colors.slate[200],
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  legendLineSwatch: {
    width: 12,
    height: 4,
    borderRadius: 2,
  },
  legendText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.slate[700],
  },
  tooltipBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
    backgroundColor: colors.slate[50],
    borderWidth: 1,
    borderColor: colors.slate[200],
  },
  tooltipDate: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[800],
  },
  tooltipStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  tooltipItem: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  tooltipDot: {
    fontSize: 12,
    color: colors.slate[400],
  },
  tooltipTotal: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.slate[900],
    fontVariant: ['tabular-nums'],
  },
  chartSurface: {
    width: '100%',
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate[100],
    paddingTop: spacing.xs,
    paddingBottom: 2,
    overflow: 'hidden',
  },
  zeroNote: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.text.muted,
    textAlign: 'center',
  },
  tapHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.slate[400],
    textAlign: 'center',
  },
});
