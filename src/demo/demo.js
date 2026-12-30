// 연습 모드에 넣을 예시 일정. 언제 실행해도 이번 달에 보이도록 오늘 기준으로 만든다.
import { createIcs } from '../core/ics-edit.js';
import { DEMO_ACCOUNT, startFakeNaver } from './fake-naver.js';

export async function startDemo() {
  const server = await startFakeNaver();
  const now = new Date();
  const at = (day, hour = 0, minute = 0) => new Date(now.getFullYear(), now.getMonth(), day, hour, minute);

  const add = (calendar, title, start, end, extra = {}) => {
    const { uid, ics } = createIcs({ title, start, end, allDay: false, ...extra });
    server.put(calendar, uid, ics);
  };
  add('family', '가족 여행', at(11), at(14), { allDay: true, location: '강릉' });
  add('family', '엄마 생일', at(17), at(18), { allDay: true, repeat: 'YEARLY' });
  add('family', '분리수거', at(1), at(2), { allDay: true, repeat: 'WEEKLY' });
  add('family', '저녁 외식', at(17, 18, 30), at(17, 20, 30), { location: '역삼동' });
  add('mine', '배드민턴', at(2, 19), at(2, 21), { repeat: 'WEEKLY' });
  add('mine', '스터디 발표 준비', at(17, 10), at(17, 12), { memo: '발표 자료 출력하기' });
  add('mine', '도서관 책 반납', at(17, 13), at(17, 13, 30));
  add('mine', '치과', at(17, 15), at(17, 16));
  add('mine', '영화', at(17, 21), at(17, 23));
  add('mine', '시험 기간', at(20), at(27), { allDay: true });
  add('mine', '밤샘 코딩', at(8, 22), at(9, 2));
  add('booking', '미용실 예약', at(23, 14), at(23, 15));

  return { serverUrl: server.serverUrl, account: DEMO_ACCOUNT };
}
