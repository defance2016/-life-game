/* 09e-profile — 個人資料 / Header 人生進度、生日三段下拉
 * 由 09d-issues.js 拆出；DEFAULT_LIFE_EXPECTANCY / BIRTH_YEAR_MIN 為本檔頂層常數。 */

// ============ 個人資料 / Header 人生進度 ============
// 預期壽命可設定（預設 100 年），用來計算人生進度百分比
const DEFAULT_LIFE_EXPECTANCY = 100;
function lifeExpectancy(){
  const v = Number(getProfile().lifeExpectancy);
  return v > 0 && isFinite(v) ? Math.min(150, Math.max(1, v)) : DEFAULT_LIFE_EXPECTANCY;
}
function getProfile(){ return db.get('profile', { name:'', birth:'', mission:'' }); }
function ageInfo(){
  const p = getProfile();
  if(!p.birth) return null;
  const b = new Date(p.birth + 'T00:00:00');
  if(isNaN(b.getTime())) return null;
  const now = new Date();
  const ms = now - b;
  if(ms < 0) return null;
  const years = ms / (365.2425 * 24 * 3600 * 1000);
  return { years, age: Math.floor(years), pct: Math.min(100, years / lifeExpectancy() * 100) };
}
function renderHeader(){
  const p = getProfile();
  const hello = document.getElementById('hello');
  const bar = document.getElementById('lifebar');
  const info = ageInfo();
  const name = (p.name || '').trim();
  if(!name && !info){
    hello.textContent = t('header.helloEmpty');
    bar.classList.add('lifebar-hide');
    return;
  }
  const parts = [];
  parts.push(name ? t('header.hiName', { name: escapeHtml(name) }) : t('header.hi'));
  if(info) parts.push(t('header.agePct', { age: info.age, pct: Math.floor(info.pct) }));
  hello.innerHTML = parts.join(' · ');
  const missionEl = document.getElementById('headerMission');
  if(missionEl){
    const mission = (p.mission || '').trim();
    missionEl.textContent = mission;
    missionEl.style.display = mission ? 'block' : 'none';
  }
  if(info){
    bar.classList.remove('lifebar-hide');
    const e = lifeExpectancy();
    // 每 10 年一個節點，刻度靠百分比定位（不用絕對寬度，窄螢幕也不會累積誤差）
    // passed：已走過的十年線，疊在色帶上改畫白線才看得見
    let marks = '';
    for(let y = 10; y < e; y += 10){
      const m = y / e * 100;
      marks += `<span class="lb-mark${m <= info.pct ? ' passed' : ''}" style="left:${m.toFixed(2)}%"></span>`;
    }
    bar.innerHTML = `
      <div class="lb-labels">
        <span class="lb-lived">${t('header.lifebarLived', { y: Math.max(0, Math.floor(info.years)) })}</span>
        <span class="lb-left">${t('header.lifebarLeft', { left: Math.max(0, Math.ceil(e - info.years)) })}</span>
      </div>
      <div class="lb-track"><i style="width:${info.pct.toFixed(1)}%"></i>${marks}</div>`;
    bar.title = t('header.lifebarTitle', { y: info.years.toFixed(1), e });
  } else {
    bar.classList.add('lifebar-hide');
  }
}
function saveProfileField(key, val){
  const p = getProfile();
  p[key] = val;
  db.set('profile', p);
  renderHeader();
  renderProfileNote();
  if (key === 'mission') checkAndUnlockBadges();
}
function renderProfileNote(partial){
  const p = getProfile();
  const note = document.getElementById('profNote');
  if(!note) return;
  // 三個下拉只選了一部分（例如只選了年）：提醒還缺什麼，而不是顯示「未填生日」
  if(partial && !p.birth){
    const y = document.getElementById('profBirthY').value;
    const m = document.getElementById('profBirthM').value;
    const d = document.getElementById('profBirthD').value;
    note.textContent = (y || m || d) ? t('profileNote.partialBirth') : t('profileNote.needBirth');
    return;
  }
  const info = ageInfo();
  if(info) note.textContent = t('profileNote.done', { y: info.years.toFixed(1), d: Math.round(info.years * 365.25), left: Math.max(0, lifeExpectancy() - info.age), e: lifeExpectancy() });
  else if(!p.birth) note.textContent = t('profileNote.needBirth');
  else if(isNaN(new Date(p.birth + 'T00:00:00').getTime())) note.textContent = t('profileNote.badDate');
  else note.textContent = t('profileNote.futureDate');
}
function initProfile(){
  const p = getProfile();
  document.getElementById('profName').value = p.name || '';
  fillBirthSelects(p.birth || '');
  document.getElementById('profMission').value = p.mission || '';
  document.getElementById('profLifeExpect').value = p.lifeExpectancy || '';
  renderHeader();
  renderProfileNote();
}

// 生日拆成三段下拉。儲存格式仍是 YYYY-MM-DD，所以 ageInfo/匯入備份等下游邏輯完全不變。
const BIRTH_YEAR_MIN = 1900;

function monthNames(){
  // 用 Intl 依目前語言產生月名，免在字典裡塞 24 條字串
  const fmt = new Intl.DateTimeFormat(LANG === 'en' ? 'en' : 'zh-Hant', { month: 'long' });
  return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(2020, i, 1)));
}

function daysInMonth(y, m){
  // m 為 1-12；new Date(y, m, 0) 取上個月最后一天
  return new Date(y, m, 0).getDate();
}

function fillSelect(el, items, placeholder){
  const frag = document.createDocumentFragment();
  if(placeholder){
    const o = document.createElement('option');
    o.value = ''; o.textContent = placeholder;
    frag.appendChild(o);
  }
  items.forEach(({ value, label }) => {
    const o = document.createElement('option');
    o.value = String(value); o.textContent = label;
    frag.appendChild(o);
  });
  el.replaceChildren(frag);
}

// 重建日下拉：天數随年月改變（2 月、30/31 天），且不能選到今天以後。
function refreshBirthDays(y, m, currentDay){
  const dayEl = document.getElementById('profBirthD');
  if(!dayEl) return;
  const maxDay = (y && m) ? daysInMonth(y, m) : 31;
  const todayDate = new Date();
  const sameMonthToday = !!y && !!m
    && todayDate.getFullYear() === Number(y)
    && todayDate.getMonth() + 1 === Number(m);
  // 選到「今年的本月」時，只列到今天；否則列到月底
  const limit = sameMonthToday ? todayDate.getDate() : maxDay;
  const items = [];
  for(let d = 1; d <= limit; d++) items.push({ value: d, label: String(d) });
  fillSelect(dayEl, items, t('profile.birthPick'));
  if(currentDay && currentDay <= limit) dayEl.value = String(currentDay);
  refreshBirthMonths(y);
}

// 年選到今年時，未來的月份不該能選（否則會出現「今年下個月」這種不可能生日）。
function refreshBirthMonths(y){
  const mEl = document.getElementById('profBirthM');
  if(!mEl) return;
  const todayDate = new Date();
  const isThisYear = Number(y) === todayDate.getFullYear();
  const maxMonth = isThisYear ? todayDate.getMonth() + 1 : 12;
  const keep = mEl.value;
  fillSelect(mEl, monthNames().slice(0, maxMonth).map((name, i) => ({ value: i + 1, label: name })), t('profile.birthPick'));
  if(keep && Number(keep) <= maxMonth) mEl.value = keep;
}

function fillBirthSelects(birth){
  const [by, bm, bd] = (birth || '').split('-');
  const thisYear = new Date().getFullYear();
  const years = [];
  for(let y = thisYear; y >= BIRTH_YEAR_MIN; y--) years.push({ value: y, label: String(y) });
  fillSelect(document.getElementById('profBirthY'), years, t('profile.birthPick'));
  fillSelect(document.getElementById('profBirthM'), monthNames().map((name, i) => ({ value: i + 1, label: name })), t('profile.birthPick'));
  document.getElementById('profBirthY').value = by || '';
  document.getElementById('profBirthM').value = bm ? String(Number(bm)) : '';
  refreshBirthDays(by, bm, bd ? Number(bd) : 0);
}

function onBirthChange(){
  const y = document.getElementById('profBirthY').value;
  const m = document.getElementById('profBirthM').value;
  const dEl = document.getElementById('profBirthD');
  const prevD = dEl.value;
  refreshBirthDays(y, m, prevD);
  if(!y || !m || !dEl.value){
    // 只選了一部分：不清掉已存的出生日，只提醒還缺什麼
    renderProfileNote(true);
    return;
  }
  const iso = `${y}-${String(m).padStart(2,'0')}-${String(dEl.value).padStart(2,'0')}`;
  // 選到未來（例如今年選了本月的未到日期）：不存，直接說明原因。
  // 不能交給 renderProfileNote()：它對「沒存檔生日」一律回 needBirth，
  // 而未來日期本來就不會被寫進 p.birth，branch futureDate 永遠走不到。
  if(iso > today()){
    document.getElementById('profNote').textContent = t('profileNote.futureDate');
    return;
  }
  saveProfileField('birth', iso);
}

