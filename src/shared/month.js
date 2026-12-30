// 날짜 계산. 메인 프로세스(어느 기간을 받을지)와 화면(어떻게 그릴지)이 같이 쓴다.
// month는 JavaScript Date처럼 0부터 시작한다. 0 = 1월, 11 = 12월

export function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfDay(date) {
  return addDays(date, 0);
}

// 달력 한 장에 보이는 전체 기간. 앞뒤로 섞여 보이는 다른 달 날짜까지 포함한다.
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const dayCount = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + dayCount) / 7);
  const start = addDays(first, -first.getDay());
  return { start, end: addDays(start, weeks * 7), weeks };
}
