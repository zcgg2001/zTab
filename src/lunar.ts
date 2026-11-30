import { FIRST_LUNAR_YEAR, LUNAR_YEARS } from './lunarData.ts';

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  leap: boolean;
}

const DAY = 86400000;
const MONTHS = '正二三四五六七八九十冬腊';
const TENS = '初十廿三';
const DIGITS = '一二三四五六七八九十';
const STEMS = '甲乙丙丁戊己庚辛壬癸';
const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
let newYears: number[] | undefined;

function dayNumber(year: number, month: number, day: number) {
  return Math.floor(Date.UTC(year, month - 1, day) / DAY);
}
function monthLength(info: number, index: number) {
  return info & (1 << index) ? 30 : 29;
}
function yearStarts() {
  if (!newYears) {
    newYears = [dayNumber(FIRST_LUNAR_YEAR, 1, 31)];
    for (const info of LUNAR_YEARS) {
      let length = 0;
      for (let i = 0; i < (info >> 13 ? 13 : 12); i++) length += monthLength(info, i);
      newYears.push(newYears[newYears.length - 1] + length);
    }
  }
  return newYears;
}

/** Converts a Gregorian date to the Chinese lunar calendar. Covers lunar years 1900–2100. */
export function toLunar(year: number, month: number, day: number): LunarDate | null {
  const target = dayNumber(year, month, day);
  const starts = yearStarts();
  if (!(target >= starts[0] && target < starts[starts.length - 1])) return null;
  let index = 0;
  while (starts[index + 1] <= target) index++;
  const info = LUNAR_YEARS[index];
  const leapMonth = info >> 13;
  let offset = target - starts[index];
  for (let i = 0; ; i++) {
    const length = monthLength(info, i);
    if (offset < length) {
      return {
        year: FIRST_LUNAR_YEAR + index,
        month: leapMonth && i >= leapMonth ? i : i + 1,
        day: offset + 1,
        leap: leapMonth > 0 && i === leapMonth,
      };
    }
    offset -= length;
  }
}

export function lunarMonthName(date: LunarDate) {
  return `${date.leap ? '闰' : ''}${MONTHS[date.month - 1]}月`;
}

export function lunarDayName(day: number) {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  return TENS[Math.floor(day / 10)] + DIGITS[(day - 1) % 10];
}

/** Returns labels such as “十月廿三”, or an empty string outside the supported range. */
export function lunarLabel(year: number, month: number, day: number) {
  const date = toLunar(year, month, day);
  return date ? lunarMonthName(date) + lunarDayName(date.day) : '';
}

export function dayGanZhi(year: number, month: number, day: number) {
  const index = (((dayNumber(year, month, day) + 17) % 60) + 60) % 60;
  return STEMS[index % 10] + BRANCHES[index % 12];
}
