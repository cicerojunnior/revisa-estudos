(()=>{
'use strict';
const STORAGE_KEY='revisa-estudos-v10';
const DEFAULT_CYCLE_DAYS=[
  ['Português','Matemática','Direito Penal'],
  ['Redação','Raciocínio Lógico','Direito Administrativo'],
  ['Português','Informática','Direito Constitucional'],
  ['Matemática','Direito Penal','Legislação Interna'],
  ['Português','Raciocínio Lógico','Processo Civil'],
  ['Redação','Informática','Direito Administrativo'],
  ['Matemática','Processo Penal','Atualidades e PCD'],
  ['Português','Raciocínio Lógico','Direito Penal'],
  ['Redação','Informática','Direito Constitucional'],
  ['Português','Direito Administrativo','Processo Civil'],
  ['Raciocínio Lógico','Processo Penal','Normas da Corregedoria']
];
const DEFAULT_CYCLE=DEFAULT_CYCLE_DAYS.flat();
const SESSIONS_PER_DAY=3;
const storageAvailable=(()=>{try{localStorage.setItem('__revisa_test','1');localStorage.removeItem('__revisa_test');return true}catch(e){return false}})();
let testDateOverride='';
const todayISO=()=>testDateOverride||(()=>{const d=new Date();return dateISO(d)})();
const dateISO=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parseDate=s=>{if(!s)return new Date();const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(s,n)=>{const d=parseDate(s);d.setDate(d.getDate()+Number(n));return dateISO(d)};
const fmtDate=(s,opts={day:'2-digit',month:'short'})=>{if(!s)return '';let text=parseDate(s).toLocaleDateString('pt-BR',opts);const monthsLong=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];const monthsShort=['jan.','fev.','mar.','abr.','mai.','jun.','jul.','ago.','set.','out.','nov.','dez.'];[...monthsLong,...monthsShort].forEach(month=>{text=text.replace(new RegExp('\\b'+month.replace('.','\\.')+'(?=\\W|$)','gi'),value=>value.charAt(0).toLocaleUpperCase('pt-BR')+value.slice(1))});return text};
const fmtLong=s=>s?parseDate(s).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'';
const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=loadState();
testDateOverride=state.settings.testDate||'';
let currentPage='home';
let initialToday=parseDate(todayISO());
let calendarMonth=new Date(initialToday.getFullYear(),initialToday.getMonth(),1);
let selectedDate=todayISO();
let cycleSessionMode=false;
let calendarView='cycle';
let cycleEditorOpen=false;
let pendingFitQueue=[];
let fitSubjectId=null;
let fitRemovalChoices={};
let cycleDragState=null;
let subjectManageMode=false;
let selectedSubjectIds=new Set();
function blankState(){return {subjects:[],studies:[],reviews:[],settings:{intervals:[1,7,30],cycleOrder:[],cyclePosition:0,cycleVersion:6,cycleStartDate:'',cycleCalendarDays:{},currentCycleBlockKey:'',dailySlots:SESSIONS_PER_DAY,testDate:''}}}
function normalizeSubjectName(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ')}
function createInitialState(){return applyDefaultCycle(blankState(),false)}
function applyDefaultCycle(data,preservePosition=true){
  const oldOrder=Array.isArray(data.settings.cycleOrder)?data.settings.cycleOrder:[];
  const oldPosition=Number(data.settings.cyclePosition)||0;
  const aliases={
    'Atualidades e PCD':['atualidades e pcd','atualidades','pcd','estatuto da pessoa com deficiencia'],
    'Normas da Corregedoria':['normas da corregedoria','normas','normas cg','normas corregedoria']
  };
  const used=new Set();
  const idsByName=new Map();
  for(const name of DEFAULT_CYCLE){
    const normalized=normalizeSubjectName(name);
    if(idsByName.has(normalized))continue;
    let subject=data.subjects.find(item=>!used.has(item.id)&&normalizeSubjectName(item.name)===normalized);
    if(!subject&&aliases[name]){
      const acceptable=new Set(aliases[name].map(normalizeSubjectName));
      subject=data.subjects.find(item=>!used.has(item.id)&&acceptable.has(normalizeSubjectName(item.name)));
    }
    if(!subject){subject={id:uid(),name,frequency:0};data.subjects.push(subject)}
    subject.name=name;used.add(subject.id);idsByName.set(normalized,subject.id);
  }
  const nextOrder=DEFAULT_CYCLE.map(name=>idsByName.get(normalizeSubjectName(name)));
  data.subjects.forEach(subject=>{subject.frequency=countInOrder(nextOrder,subject.id)});
  data.settings.cycleOrder=nextOrder;
  data.settings.cyclePosition=preservePosition?rebaseCyclePosition(oldOrder,nextOrder,oldPosition):0;
  data.settings.cycleVersion=6;
  data.settings.dailySlots=SESSIONS_PER_DAY;
  data.settings.cycleStartDate=data.settings.cycleStartDate||todayISO();
  return data;
}
function countInOrder(order,id){return order.reduce((total,item)=>total+(item===id?1:0),0)}
function rebaseCyclePosition(oldOrder,newOrder,oldPosition){
  if(!newOrder.length)return 0;
  if(!oldOrder.length)return 0;
  const oldLength=oldOrder.length;
  const position=Math.max(0,Number(oldPosition)||0);
  const round=Math.floor(position/oldLength);
  const oldIndex=position%oldLength;const currentId=oldOrder[oldIndex];
  const candidates=[];newOrder.forEach((id,index)=>{if(id===currentId)candidates.push(index)});
  let newIndex=candidates.length?candidates.sort((a,b)=>Math.abs(a-oldIndex)-Math.abs(b-oldIndex))[0]:-1;
  if(newIndex<0)newIndex=Math.min(oldIndex,newOrder.length-1);
  return round*newOrder.length+newIndex;
}
function syncFrequenciesFromOrder(){
  const order=Array.isArray(state.settings.cycleOrder)?state.settings.cycleOrder:[];
  state.subjects.forEach(subject=>{subject.frequency=countInOrder(order,subject.id)});
}
function setCycleOrder(nextOrder,{preserveNext=true}={}){
  const oldOrder=Array.isArray(state.settings.cycleOrder)?state.settings.cycleOrder:[];
  const oldPosition=Number(state.settings.cyclePosition)||0;
  const validIds=new Set(state.subjects.map(subject=>subject.id));
  const clean=nextOrder.filter(id=>validIds.has(id));
  state.settings.cycleOrder=clean;
  state.settings.cyclePosition=preserveNext?rebaseCyclePosition(oldOrder,clean,oldPosition):0;
  syncFrequenciesFromOrder();
  state.settings.cycleVersion=6;
}
function reconcileCycleState(data){
  const validIds=new Set(data.subjects.map(subject=>subject.id));
  let order=Array.isArray(data.settings.cycleOrder)?data.settings.cycleOrder.filter(id=>validIds.has(id)):[];
  const hadStoredOrder=order.length>0;
  if(!hadStoredOrder){
    const active=data.subjects.filter(subject=>Number(subject.frequency)>0);
    order=weightedOrder(active).map(subject=>subject.id);
  }
  const original=[...order];
  for(const subject of data.subjects){
    let desired=Number(subject.frequency);
    if(!Number.isFinite(desired))desired=countInOrder(order,subject.id);
    desired=Math.max(0,Math.min(30,Math.floor(desired)));
    subject.frequency=desired;
    let count=countInOrder(order,subject.id);
    while(count<desired){order.push(subject.id);count++}
    while(count>desired){
      const index=order.lastIndexOf(subject.id);
      if(index<0)break;
      order.splice(index,1);count--;
    }
  }
  data.settings.cycleOrder=order;
  data.settings.cyclePosition=rebaseCyclePosition(original,order,Number(data.settings.cyclePosition)||0);
  data.settings.cycleVersion=6;
  return data;
}
function rebuildCycleCalendarDays(data){
  data.settings.cycleCalendarDays=data.settings.cycleCalendarDays&&typeof data.settings.cycleCalendarDays==='object'?data.settings.cycleCalendarDays:{};
  const order=Array.isArray(data.settings.cycleOrder)?data.settings.cycleOrder:[];
  const studies=(data.studies||[]).filter(study=>study.source==='cycle'&&study.status==='done').sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||Number(a.cyclePosition||0)-Number(b.cyclePosition||0));
  studies.forEach(study=>{
    const pos=Math.max(0,Number(study.cyclePosition)||0),total=Math.max(1,order.length),within=pos%total,dayIndex=Math.floor(within/SESSIONS_PER_DAY),slot=within%SESSIONS_PER_DAY;
    if(!study.cycleBlockKey)study.cycleBlockKey=`legacy-${Math.floor(pos/total)}-${dayIndex}`;
    if(!Number.isInteger(study.cycleSlot))study.cycleSlot=slot;
    if(!data.settings.cycleCalendarDays[study.cycleBlockKey]){
      data.settings.cycleCalendarDays[study.cycleBlockKey]={key:study.cycleBlockKey,date:study.date,dayNumber:dayIndex+1,cycleRound:Math.floor(pos/total)+1,subjects:order.slice(dayIndex*SESSIONS_PER_DAY,(dayIndex+1)*SESSIONS_PER_DAY)};
    }
  });
  if(!data.settings.cycleStartDate){const first=Object.values(data.settings.cycleCalendarDays).filter(day=>day.date).sort((a,b)=>a.date.localeCompare(b.date))[0];data.settings.cycleStartDate=first?.date||'';}
  const total=Math.max(1,order.length),position=Math.max(0,Number(data.settings.cyclePosition)||0),slot=(position%total)%SESSIONS_PER_DAY;
  if(slot>0){const previous=studies.filter(study=>study.source==='cycle'&&Number(study.cyclePosition)===position-1).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')))[0];data.settings.currentCycleBlockKey=previous?.cycleBlockKey||data.settings.currentCycleBlockKey||'';}
  else data.settings.currentCycleBlockKey='';
  data.settings.cycleVersion=6;
}
function currentCycleBlockMeta(position=state.settings.cyclePosition){
  const order=cycleOrder();if(!order.length)return {key:'',dayIndex:0,dayNumber:1,slot:0,subjects:[]};
  const total=order.length,within=Math.max(0,Number(position)||0)%total,dayIndex=Math.floor(within/SESSIONS_PER_DAY),slot=within%SESSIONS_PER_DAY;
  return {key:state.settings.currentCycleBlockKey||'',dayIndex,dayNumber:dayIndex+1,slot,subjects:order.slice(dayIndex*SESSIONS_PER_DAY,(dayIndex+1)*SESSIONS_PER_DAY)};
}
function cycleBlocksForDate(date){
  return Object.values(state.settings.cycleCalendarDays||{}).filter(block=>block.date===date).sort((a,b)=>(a.cycleRound||1)-(b.cycleRound||1)||(a.dayNumber||1)-(b.dayNumber||1));
}
function upgradeToContinuousCycle(data){
  const legacyCycle=data.studies.filter(study=>study.source==='cycle').sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
  let completed=0;
  while(completed<legacyCycle.length&&legacyCycle[completed].status==='done')completed++;
  data.studies=data.studies.filter(study=>study.source!=='cycle'||study.status==='done');
  data.settings.cycleOrder=weightedOrder(data.subjects.filter(subject=>Number(subject.frequency)>0)).map(subject=>subject.id);
  data.settings.cyclePosition=completed;
  data.settings.cycleVersion=3;
  return data;
}
function loadState(){
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(!raw)return createInitialState();
    const parsed=JSON.parse(raw);
    const base=blankState();
    const data={...base,...parsed,subjects:Array.isArray(parsed.subjects)?parsed.subjects:[],studies:Array.isArray(parsed.studies)?parsed.studies:[],reviews:Array.isArray(parsed.reviews)?parsed.reviews:[],settings:{...base.settings,...(parsed.settings||{})}};
    testDateOverride=typeof data.settings.testDate==='string'?data.settings.testDate:'';
    data.subjects=data.subjects.map(subject=>({...subject,id:subject.id||uid(),name:String(subject.name||'Matéria'),frequency:Number.isFinite(Number(subject.frequency))?Math.max(0,Math.min(30,Math.floor(Number(subject.frequency)))):1,color:subject.color||defaultSubjectColor(subject.name||'Matéria')}));
    if(Number(data.settings.cycleVersion||0)<3)upgradeToContinuousCycle(data);
    if(Number(data.settings.cycleVersion||0)<5)applyDefaultCycle(data,true);
    data.settings.cycleStartDate=data.settings.cycleStartDate||todayISO();
    reconcileCycleState(data);
    rebuildCycleCalendarDays(data);
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(data))}catch(saveError){}
    return data;
  }catch(e){return createInitialState()}
}
function save(){if(!storageAvailable){toast('O armazenamento local está bloqueado neste navegador. Exporte um backup para não perder os dados.');return}try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));}catch(e){toast('Não foi possível salvar. Exporte um backup e verifique o espaço do navegador.')}}
function toast(msg,action=null){
  const el=document.getElementById('toast'),message=document.getElementById('toastMessage'),actionButton=document.getElementById('toastAction');
  message.textContent=msg;actionButton.classList.add('hidden');actionButton.onclick=null;
  if(action&&typeof action.onClick==='function'){actionButton.textContent=action.label||'Desfazer';actionButton.classList.remove('hidden');actionButton.onclick=()=>{clearTimeout(toast.timer);el.classList.remove('show');action.onClick()}}
  el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),action?6500:2800);
}
function subjectName(id,fallback=''){return state.subjects.find(subject=>subject.id===id)?.name||fallback||'Matéria'}
function defaultSubjectColor(name){
  const n=normalizeSubjectName(name);
  const map=[
    [/portugues|lingua portuguesa/,'#f28c28'],[/direito penal/,'#e6c229'],[/processo penal/,'#e85aa8'],[/processo civil/,'#ec78a8'],[/informatica/,'#36a66a'],[/raciocinio logico/,'#63ad65'],[/direito constitucional/,'#f5b8d2'],[/direito administrativo/,'#b8c94a'],[/matematica/,'#4b8bd8'],[/redacao/,'#8b72cf'],[/legislacao interna/,'#d58a42'],[/atualidades|pcd/,'#38a6a6'],[/normas da corregedoria|normas/,'#8b9bb5']
  ];
  return map.find(([re])=>re.test(n))?.[1]||'#64748b';
}
function subjectColor(id){return state.subjects.find(s=>s.id===id)?.color||defaultSubjectColor(subjectName(id));}
function subjectColorStyle(id){const c=subjectColor(id);return `--subject-color:${c};--subject-tint:${c}18;`}
function addSubject(name,frequency=0,color=null){
  name=String(name||'').trim();if(!name)return null;
  if(state.subjects.some(subject=>normalizeSubjectName(subject.name)===normalizeSubjectName(name)))return null;
  const id=uid();const safeFrequency=Math.max(0,Math.min(30,Math.floor(Number(frequency)||0)));
  state.subjects.push({id,name,frequency:safeFrequency,color:color||defaultSubjectColor(name)});
  if(safeFrequency>0){const order=cycleOrder();for(let i=0;i<safeFrequency;i++)order.push(id);setCycleOrder(order)}
  return id;
}
function setPage(page){currentPage=page;document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.page===page));document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='page-'+page));render();window.scrollTo({top:0,behavior:'smooth'})}
function openModal(id){if(id==='reviewModal')populateSubjectSelect('reviewSubject');document.getElementById(id).classList.add('open')}
function closeModal(id){document.getElementById(id).classList.remove('open')}
function populateSubjectSelect(id){const el=document.getElementById(id);const old=el.value;el.innerHTML='<option value="">Selecione...</option>'+state.subjects.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('');if(state.subjects.some(s=>s.id===old))el.value=old}
function createReviews(study){const intervals=state.settings.intervals.map(Number).filter(n=>Number.isFinite(n)&&n>0);intervals.forEach((n,i)=>state.reviews.push({id:uid(),studyId:study.id,subjectId:study.subjectId,subjectName:study.subjectName,topic:study.topic||'',date:addDays(study.date,n),interval:n,status:'pending',createdAt:todayISO()}))}
function registerStudy({subjectId,date,topic='',notes=''}){const s=state.subjects.find(x=>x.id===subjectId);if(!s)return;const study={id:uid(),subjectId,subjectName:s.name,date,topic:topic.trim(),notes:notes.trim(),status:'done',completedAt:todayISO(),source:'manual'};state.studies.push(study);createReviews(study);save();toast('Estudo registrado e revisões programadas!');render()}
function cycleOrder(){
  const validIds=new Set(state.subjects.map(subject=>subject.id));
  return (Array.isArray(state.settings.cycleOrder)?state.settings.cycleOrder:[]).filter(id=>validIds.has(id));
}
function nextCycleSubject(){const order=cycleOrder();if(!order.length)return null;const position=Math.max(0,Number(state.settings.cyclePosition)||0);const id=order[position%order.length];return state.subjects.find(subject=>subject.id===id)||null}
function removeSubjectFromCycle(subjectId){setCycleOrder(cycleOrder().filter(id=>id!==subjectId))}
function setSubjectFrequency(subjectId,newFrequency){
  const subject=state.subjects.find(item=>item.id===subjectId);if(!subject)return;
  const desired=Math.max(0,Math.min(30,Math.floor(Number(newFrequency)||0)));
  const order=cycleOrder();const current=countInOrder(order,subjectId);
  if(desired>current){for(let i=current;i<desired;i++)order.push(subjectId)}
  else if(desired<current){let remove=current-desired;for(let i=order.length-1;i>=0&&remove>0;i--){if(order[i]===subjectId){order.splice(i,1);remove--}}}
  setCycleOrder(order);
}
function addCycleSession(subjectId){
  if(!state.subjects.some(subject=>subject.id===subjectId)){toast('Selecione uma matéria cadastrada.');return}
  const order=cycleOrder();order.push(subjectId);setCycleOrder(order);save();render();toast(`Sessão adicionada ao fim do ciclo: ${subjectName(subjectId)}.`)
}
function removeCycleSession(index){
  const order=cycleOrder();if(index<0||index>=order.length)return;
  const previousOrder=order.slice(),previousPosition=Number(state.settings.cyclePosition)||0;
  const removedId=order[index];order.splice(index,1);setCycleOrder(order);save();render();
  toast(`Sessão de ${subjectName(removedId)} removida.`,{label:'Desfazer',onClick:()=>{setCycleOrder(previousOrder);state.settings.cyclePosition=previousPosition;save();render();toast('A sessão foi restaurada na posição original.')}})
}
function cycleSessionsOnDate(date){return state.studies.filter(item=>item.source==='cycle'&&item.status==='done'&&item.date===date).length}
function canUndoCycleStudy(study){return !!study&&study.source==='cycle'&&study.status==='done'&&Number(study.cyclePosition)===Math.max(0,Number(state.settings.cyclePosition)||0)-1}
function registerCycleStudy({date,topic='',notes=''}){
  const order=cycleOrder();const subject=nextCycleSubject();
  if(!subject||!order.length){toast('Adicione ao menos uma sessão ao ciclo.');return false}
  const recordedDate=date||todayISO();if(recordedDate!==todayISO()){toast(`A sessão só pode ser concluída na data atual do Revisa (${fmtDate(todayISO(),{day:'2-digit',month:'long',year:'numeric'})}). Ajuste a data de teste em Configurações para simular outro dia.`);return false}const alreadyToday=state.studies.filter(item=>item.source==='cycle'&&item.status==='done'&&item.date===recordedDate).length;
  if(alreadyToday>=SESSIONS_PER_DAY){toast('Você já registrou as três sessões do ciclo nesta data. O próximo bloco poderá ser registrado em outro dia.');return false}
  const position=Math.max(0,Number(state.settings.cyclePosition)||0),total=order.length,within=position%total;
  const dayIndex=Math.floor(within/SESSIONS_PER_DAY),slot=within%SESSIONS_PER_DAY;
  const round=Math.floor(position/total)+1;
  const currentKey=state.settings.currentCycleBlockKey;
  let blockKey=currentKey;
  if(slot===0||!blockKey||!state.settings.cycleCalendarDays?.[blockKey])blockKey=uid();
  
  state.settings.cycleCalendarDays=state.settings.cycleCalendarDays||{};
  const blockSubjects=order.slice(dayIndex*SESSIONS_PER_DAY,(dayIndex+1)*SESSIONS_PER_DAY);
  state.settings.cycleCalendarDays[blockKey]={key:blockKey,date:recordedDate,dayNumber:dayIndex+1,cycleRound:round,subjects:blockSubjects};
  state.settings.currentCycleBlockKey=slot===SESSIONS_PER_DAY-1?'':blockKey;
  if(!state.settings.cycleStartDate)state.settings.cycleStartDate=recordedDate;
  const study={id:uid(),subjectId:subject.id,subjectName:subject.name,date:recordedDate,topic:topic.trim(),notes:notes.trim(),status:'done',completedAt:todayISO(),source:'cycle',cyclePosition:position,cycleBlockKey:blockKey,cycleSlot:slot,cycleDayNumber:dayIndex+1,cycleRound:round};
  state.studies.push(study);state.settings.cyclePosition=position+1;createReviews(study);save();toast(`Sessão registrada: ${subject.name}. O ciclo avançou para a próxima matéria.`);render();return true
}
function syncStudySubmitAvailability(){
  const dateInput=document.getElementById('studyDate'),button=document.getElementById('studySubmit');
  if(!dateInput||!button)return;
  const allowed=dateInput.value===todayISO();button.disabled=!allowed;
  button.title=allowed?'':`Para concluir, use a data atual do Revisa: ${fmtDate(todayISO(),{day:'2-digit',month:'long',year:'numeric'})}.`;
}
function openNextCycleStudy(){
  if(cycleSessionsOnDate(todayISO())>=SESSIONS_PER_DAY){toast('As três sessões de hoje já foram concluídas. Retome o ciclo em outro dia.');return}
  const subject=nextCycleSubject();if(!subject){toast('Adicione matérias ao ciclo primeiro.');return}
  cycleSessionMode=true;
  document.getElementById('studySubject').value=subject.id;
  document.getElementById('studySubjectDisplay').textContent=subject.name;
  const meta=currentCycleBlockMeta();
  document.getElementById('studyDate').value=todayISO();syncStudySubmitAvailability();
  const note=document.getElementById('cycleDateNote');note.classList.remove('hidden');
  note.textContent=`Dia ${String(meta.dayNumber).padStart(2,'0')} · Sessão ${meta.slot+1} de 3. A data real será registrada no calendário.`;
  document.getElementById('studyTopic').value='';document.getElementById('studyNotes').value='';
  document.getElementById('studyModalTitle').textContent='Registrar próxima sessão';
  document.getElementById('studySubmit').textContent='Concluir sessão e avançar ciclo';openModal('studyModal');
}
function weightedOrder(subjects){
  const normalized=subjects.map(subject=>({...subject,frequency:Math.max(0,Math.floor(Number(subject.frequency)||0))})).filter(subject=>subject.frequency>0);
  const total=normalized.reduce((sum,subject)=>sum+subject.frequency,0);if(!total)return [];
  const current=normalized.map(()=>0);const out=[];
  for(let k=0;k<total;k++){
    let best=0;
    for(let i=0;i<normalized.length;i++){current[i]+=normalized[i].frequency;if(current[i]>current[best])best=i;}
    current[best]-=total;out.push(normalized[best]);
  }
  return out;
}
function generateCycle(){
  const subjects=state.subjects.filter(subject=>Number(subject.frequency)>0);
  if(!subjects.length){toast('Defina frequência maior que zero para pelo menos uma matéria.');return}
  if(!confirm('Distribuir automaticamente as sessões de acordo com as frequências? A ordem manual atual será substituída, mas o próximo assunto pendente e o histórico serão preservados quando possível.'))return;
  const order=weightedOrder(subjects).map(subject=>subject.id);setCycleOrder(order);save();toast(`Sequência redistribuída: ${order.length} sessões por ciclo.`);render();
}
function openCycleFitDialog(subjectId){
  const subject=state.subjects.find(item=>item.id===subjectId);if(!subject)return;
  fitSubjectId=subjectId;fitRemovalChoices={};
  const current=countInOrder(cycleOrder(),subjectId);
  document.getElementById('cycleFitSubjectName').textContent=subject.name;
  document.getElementById('cycleFitCurrentWeight').textContent=`Peso atual: ${current}`;
  document.getElementById('cycleFitFrequency').value=Math.max(1,current+1);
  renderCycleFitChoices();
  const modal=document.getElementById('cycleFitModal');modal.classList.add('open');modal.setAttribute('aria-hidden','false');
}
function closeCycleFitDialog(){
  const modal=document.getElementById('cycleFitModal');modal.classList.remove('open');modal.setAttribute('aria-hidden','true');
  fitSubjectId=null;fitRemovalChoices={};
  if(pendingFitQueue.length)openNextFitQueueItem();
}
function openNextFitQueueItem(){
  if(!pendingFitQueue.length)return;
  const id=pendingFitQueue.shift();
  if(state.subjects.some(subject=>subject.id===id))openCycleFitDialog(id);
  else openNextFitQueueItem();
}
function renderCycleFitChoices(){
  if(!fitSubjectId)return;
  const order=cycleOrder(),current=countInOrder(order,fitSubjectId),target=Math.max(1,Math.min(30,Number(document.getElementById('cycleFitFrequency').value)||1));
  const baseTotal=order.length-current+target,removeNeeded=baseTotal%SESSIONS_PER_DAY;
  const chosen=Object.values(fitRemovalChoices).reduce((sum,value)=>sum+(Number(value)||0),0);
  document.getElementById('cycleFitSummary').innerHTML=`<div class="fit-summary-line"><span>Depois de incluir a matéria</span><strong>${baseTotal} sessões</strong></div><div class="fit-summary-line"><span>Para fechar blocos de 3, retirar</span><strong>${removeNeeded} sessão(ões)</strong></div><div class="fit-summary-line total"><span>Total final</span><strong>${baseTotal-removeNeeded} sessões · ${Math.ceil((baseTotal-removeNeeded)/3)} dias</strong></div>`;
  const eligible=state.subjects.filter(subject=>subject.id!==fitSubjectId&&countInOrder(order,subject.id)>0);
  const root=document.getElementById('cycleFitRemovals');
  root.innerHTML=removeNeeded===0?'<div class="empty compact">Com esse peso, o ciclo já fecha em blocos de três. Não é necessário retirar sessões.</div>':eligible.map(subject=>{
    const weight=countInOrder(order,subject.id),value=Math.min(weight,Number(fitRemovalChoices[subject.id])||0);
    return `<div class="fit-removal-row"><div class="fit-removal-main"><strong>${esc(subject.name)}</strong><span>Peso atual: <b>${weight}</b></span></div><label class="fit-remove-control"><span>Retirar</span><input type="number" min="0" max="${weight}" step="1" value="${value}" data-fit-remove="${subject.id}" aria-label="Quantidade a retirar de ${esc(subject.name)}"></label></div>`;
  }).join('');
  document.getElementById('cycleFitValidation').textContent=`Selecionadas: ${chosen} de ${removeNeeded} sessão(ões) necessárias.`;
  const valid=chosen===removeNeeded&&eligible.every(subject=>(Number(fitRemovalChoices[subject.id])||0)<=countInOrder(order,subject.id));
  document.getElementById('applyBalancedCycle').disabled=!valid;
  document.getElementById('applyBalancedCycle').title=valid?'Aplicar a redistribuição':'Selecione exatamente a quantidade de sessões que deve ser retirada.';
}
function finishFitQueue(){
  save();render();
  if(pendingFitQueue.length)openNextFitQueueItem();
  else{fitSubjectId=null;document.getElementById('cycleFitModal').classList.remove('open');document.getElementById('cycleFitModal').setAttribute('aria-hidden','true');}
}
function appendFitSubjectToEnd(){
  if(!fitSubjectId)return;const order=cycleOrder(),current=countInOrder(order,fitSubjectId),target=Number(document.getElementById('cycleFitFrequency').value);
  if(!Number.isInteger(target)||target<current||target>30){toast(`O peso deve ser um inteiro entre ${current} e 30.`);return}
  for(let n=current;n<target;n++)order.push(fitSubjectId);
  setCycleOrder(order);finishFitQueue();toast('Matéria adicionada ao final da sequência. O último bloco pode ficar incompleto.');
}
function applyBalancedFit(){
  if(!fitSubjectId)return;const order=cycleOrder(),current=countInOrder(order,fitSubjectId),target=Number(document.getElementById('cycleFitFrequency').value);
  const baseTotal=order.length-current+target,removeNeeded=baseTotal%SESSIONS_PER_DAY;
  const chosen=Object.values(fitRemovalChoices).reduce((sum,value)=>sum+(Number(value)||0),0);
  if(!Number.isInteger(target)||target<1||target>30||chosen!==removeNeeded){toast(`Escolha exatamente ${removeNeeded} sessão(ões) para retirar.`);return}
  const counts=new Map(state.subjects.map(subject=>[subject.id,countInOrder(order,subject.id)]));counts.set(fitSubjectId,target);
  for(const [id,value] of Object.entries(fitRemovalChoices)){const remove=Number(value)||0;if(remove>(counts.get(id)||0)){toast('A quantidade selecionada ultrapassa o peso atual de uma matéria.');return}counts.set(id,(counts.get(id)||0)-remove)}
  const weighted=state.subjects.map(subject=>({...subject,frequency:counts.get(subject.id)||0}));
  const newOrder=weightedOrder(weighted).map(subject=>subject.id);
  setCycleOrder(newOrder);finishFitQueue();toast(`Ciclo reorganizado em ${newOrder.length/3} dias completos. Os pesos foram atualizados na aba Matérias.`);
}
function keepFitSubjectInactive(){
  if(!fitSubjectId)return;const subject=state.subjects.find(item=>item.id===fitSubjectId);if(subject)subject.frequency=countInOrder(cycleOrder(),fitSubjectId);
  finishFitQueue();toast('Matéria mantida no cadastro sem novas aparições no ciclo.');
}
function activeReviews(){return state.reviews.filter(r=>r.status!=='done')}
function canCompleteOnCurrentDate(date){return !!date&&date===todayISO()}
function completeReview(id){
  const review=state.reviews.find(item=>item.id===id);if(!review||review.status==='done')return;
  if(!canCompleteOnCurrentDate(review.date)){toast(`Esta revisão só poderá ser concluída em ${fmtDate(review.date,{day:'2-digit',month:'long',year:'numeric'})}.`);return}
  review.status='done';review.completedAt=todayISO();save();toast(`Revisão concluída: ${subjectName(review.subjectId,review.subjectName)}.`);render();
}
function undoReview(id){
  const review=state.reviews.find(item=>item.id===id);if(!review||review.status!=='done')return;
  review.status='pending';delete review.completedAt;save();toast(`Conclusão desfeita: revisão de ${subjectName(review.subjectId,review.subjectName)} voltou às pendentes.`);render();
}
function postponeReview(id,days=1){
  const review=state.reviews.find(item=>item.id===id);if(!review||review.status==='done'||review.interval==null||review.postponedAt)return;
  if(!canCompleteOnCurrentDate(review.date)){toast('Só é possível adiar uma revisão na data prevista ou depois dela.');return}
  const safeDays=Math.max(1,Math.min(365,Math.floor(Number(days)||1)));
  review.originalDate=review.date;review.date=addDays(review.date,safeDays);review.postponedAt=todayISO();review.postponedDays=safeDays;
  save();const targetDate=review.date;toast(`Revisão adiada para ${fmtDate(targetDate,{day:'2-digit',month:'long',year:'numeric'})}.`,{label:'Desfazer',onClick:()=>undoPostpone(id)});render();
}
function undoPostpone(id){
  const review=state.reviews.find(item=>item.id===id);if(!review||!review.postponedAt||review.status==='done')return;
  const oldDate=review.originalDate||addDays(review.date,-(Number(review.postponedDays)||1));review.date=oldDate;delete review.originalDate;delete review.postponedAt;delete review.postponedDays;save();toast('Adiamento desfeito. A revisão voltou à data original.');render();
}
function deleteAvulsaReview(id){
  const index=state.reviews.findIndex(item=>item.id===id&&item.interval==null);if(index<0)return;
  const [removed]=state.reviews.splice(index,1);save();toast('Revisão avulsa removida.',{label:'Desfazer',onClick:()=>{state.reviews.splice(Math.min(index,state.reviews.length),0,removed);save();render();toast('Revisão avulsa restaurada.')}});render();
}
function completeStudy(id){
  const study=state.studies.find(item=>item.id===id);if(!study||study.status==='done')return;
  if(!canCompleteOnCurrentDate(study.date)){toast(`Este estudo só poderá ser concluído em ${fmtDate(study.date,{day:'2-digit',month:'long',year:'numeric'})}.`);return}
  study.status='done';study.completedAt=todayISO();createReviews(study);save();toast(`Estudo concluído: ${subjectName(study.subjectId,study.subjectName)}.`);render();
}
function undoStudy(id){
  const study=state.studies.find(item=>item.id===id);if(!study||study.status!=='done')return;
  if(study.source==='cycle'){
    if(!canUndoCycleStudy(study)){toast('Para desfazer esta sessão, desfaça primeiro as sessões concluídas depois dela.');return}
    state.studies=state.studies.filter(item=>item.id!==study.id);
    state.reviews=state.reviews.filter(review=>review.studyId!==study.id);
    state.settings.cyclePosition=Math.max(0,(Number(state.settings.cyclePosition)||0)-1);
    const key=study.cycleBlockKey;
    const remainingInBlock=state.studies.some(item=>item.source==='cycle'&&item.status==='done'&&item.cycleBlockKey===key);
    if(!remainingInBlock&&key&&state.settings.cycleCalendarDays)delete state.settings.cycleCalendarDays[key];
    const order=cycleOrder(),position=Number(state.settings.cyclePosition)||0,total=Math.max(1,order.length);
    const previous=state.studies.find(item=>item.source==='cycle'&&item.status==='done'&&Number(item.cyclePosition)===position-1);
    state.settings.currentCycleBlockKey=(position%total)%SESSIONS_PER_DAY>0?(previous?.cycleBlockKey||''):'';
    if(!state.studies.some(item=>item.source==='cycle'&&item.status==='done'))state.settings.cycleStartDate='';
    save();toast(`Sessão de ${subjectName(study.subjectId,study.subjectName)} desfeita. As revisões criadas por ela também foram removidas.`);render();return;
  }
  study.status='planned';delete study.completedAt;state.reviews=state.reviews.filter(review=>review.studyId!==study.id);save();toast(`Conclusão do estudo de ${subjectName(study.subjectId,study.subjectName)} desfeita.`);render();
}
function reviewsForDate(date){return state.reviews.filter(r=>r.date===date)}
function studiesForDate(date){return state.studies.filter(s=>s.date===date)}
function eventReviewHTML(r){
  const overdue=r.status!=='done'&&r.date<todayISO();
  const avulsa=r.interval==null;
  const postponed=!!r.postponedAt;
  const status=r.status==='done'?'<span class="pill green">Concluída</span>':overdue?'<span class="pill red">Atrasada</span>':'<span class="pill orange">Pendente</span>';
  const kind=avulsa?'<span class="review-kind-chip avulsa">Avulsa</span>':postponed?'<span class="review-kind-chip postponed">Adiada</span>':'<span class="review-kind-chip normal">Programada</span>';
  const eligible=canCompleteOnCurrentDate(r.date);
  const disabledReason=`Disponível em ${fmtDate(r.date,{day:'2-digit',month:'short',year:'numeric'})}`;
  let actionHtml='';
  if(r.status==='done'){
    actionHtml=`<div class="review-action-stack">${status}<div class="event-actions"><button class="btn small tonal" data-action="undo-review" data-id="${r.id}">Desfazer conclusão</button>${avulsa?`<button class="btn small danger-soft" data-action="delete-review" data-id="${r.id}">Remover</button>`:''}</div></div>`;
  }else{
    const complete=`<button class="btn small primary" data-action="done-review" data-id="${r.id}" ${eligible?'':'disabled title="'+disabledReason+'"'}>Concluir</button>`;
    if(avulsa){
      actionHtml=`<div class="review-action-stack">${status}<div class="event-actions">${complete}<button class="btn small danger-soft" data-action="delete-review" data-id="${r.id}">Remover</button></div></div>`;
    }else if(postponed){
      actionHtml=`<div class="review-action-stack">${status}<div class="event-actions">${complete}<button class="btn small tonal" data-action="undo-postpone" data-id="${r.id}">Desfazer adiamento</button></div></div>`;
    }else{
      const canPostpone=eligible;
      actionHtml=`<div class="review-action-stack">${status}<div class="event-actions">${complete}<button class="btn small tonal" data-action="snooze-review" data-id="${r.id}" data-days="1" ${canPostpone?'':'disabled title="Só pode adiar na data prevista ou depois dela"'}>+1 dia</button></div></div>`;
    }
  }
  const label=avulsa?'Revisão avulsa':`Revisão D+${r.interval}`;
  const dateInfo=postponed&&r.originalDate?` · Adiada de ${fmtDate(r.originalDate,{day:'2-digit',month:'short'})}`:'';
  const completedInfo=r.status==='done'&&r.completedAt?` · Concluída em ${fmtDate(r.completedAt)}`:'';
  return `<div class="event subject-colored review-event ${avulsa?'is-avulsa':''} ${postponed?'is-postponed':''}" style="${subjectColorStyle(r.subjectId)}"><span class="event-mark review ${avulsa?'avulsa-mark':''} ${postponed?'postponed-mark':''}"></span><div class="event-main"><div class="event-title">${esc(subjectName(r.subjectId,r.subjectName))}${r.topic?' — '+esc(r.topic):''}</div><div class="event-meta">${label} · ${fmtDate(r.date,{day:'2-digit',month:'short',year:'numeric'})}${dateInfo}${completedInfo}${overdue?' · Atrasada':''}</div><div class="review-kind-row">${kind}</div></div><div class="review-event-status">${actionHtml}</div></div>`;
}
function studyHTML(s,{showActions=true}={}){
  const done=s.status==='done',undoable=s.source!=='cycle'||canUndoCycleStudy(s);
  let actions='';
  if(showActions){
    if(done)actions=undoable?`<button class="btn small tonal" data-action="undo-study" data-id="${s.id}">Desfazer</button>`:'<span class="pill green" title="Desfaça primeiro as sessões mais recentes">Concluído</span>';
    else{const eligible=canCompleteOnCurrentDate(s.date);actions=`<button class="btn small primary" data-action="done-study" data-id="${s.id}" ${eligible?'':'disabled title="Disponível em '+fmtDate(s.date,{day:'2-digit',month:'short',year:'numeric'})+'"'}>Concluir</button>`;}
  }
  return `<div class="event subject-colored" style="${subjectColorStyle(s.subjectId)}"><span class="event-mark ${done?'done':''}"></span><div class="event-main"><div class="event-title">${esc(subjectName(s.subjectId,s.subjectName))}${s.topic?' — '+esc(s.topic):''}</div><div class="event-meta">${done?`Concluído em ${fmtDate(s.completedAt||s.date)}`:'Estudo programado'}${s.source==='cycle'?' · Ciclo':''}</div></div>${actions?`<div class="event-actions">${actions}</div>`:''}</div>`;
}
function renderSubjectPerformance(){
  const root=document.getElementById('subjectPerformance');if(!root)return;
  const rows=state.subjects.map(subject=>{
    const studies=state.studies.filter(item=>item.subjectId===subject.id&&item.status==='done').length;
    const reviews=state.reviews.filter(item=>item.subjectId===subject.id&&item.status==='done').length;
    const overdue=state.reviews.filter(item=>item.subjectId===subject.id&&item.status!=='done'&&item.date<todayISO()).length;
    return {subject,studies,reviews,overdue};
  }).sort((a,b)=>a.studies-b.studies||a.subject.name.localeCompare(b.subject.name,'pt-BR'));
  const totalStudies=rows.reduce((sum,row)=>sum+row.studies,0),average=rows.length?totalStudies/rows.length:0;
  const max=Math.max(1,...rows.map(row=>row.studies));
  const attentionCount=average>0?rows.filter(row=>row.studies<average*.5).length:0;
  const summary=document.getElementById('performanceSummary');if(summary)summary.textContent=totalStudies?`${totalStudies} estudos registrados · ${attentionCount} matéria(s) com pouca atenção`:'Aguardando os primeiros estudos';
  root.innerHTML=rows.length?rows.map(row=>{
    const low=average>0&&row.studies<average*.5;
    const pct=Math.round(row.studies/max*100);
    return `<div class="performance-row subject-colored" style="${subjectColorStyle(row.subject.id)}"><div class="performance-row-head"><strong>${esc(row.subject.name)}</strong>${low?'<span class="pill orange">Pouca atenção</span>':''}</div><div class="performance-track"><span style="width:${pct}%;background:${subjectColor(row.subject.id)}"></span></div><div class="performance-metrics"><span><b>${row.studies}</b> estudos</span><span><b>${row.reviews}</b> revisões concluídas</span><span class="${row.overdue?'overdue-count':''}"><b>${row.overdue}</b> atrasadas</span></div></div>`;
  }).join(''):'<div class="empty"><strong>Nenhuma matéria cadastrada.</strong>Cadastre suas matérias para acompanhar o desempenho.</div>';
}
function renderHome(){const today=todayISO();const pending=activeReviews();const dueToday=pending.filter(r=>r.date===today);const overdue=pending.filter(r=>r.date<today);const week=pending.filter(r=>r.date>today&&r.date<=addDays(today,7));const done=state.studies.filter(s=>s.status==='done').length;document.getElementById('todayLabel').textContent=fmtLong(today).replace(/^./,c=>c.toUpperCase());document.getElementById('statToday').textContent=dueToday.length;document.getElementById('statOverdue').textContent=overdue.length;document.getElementById('statWeek').textContent=week.length;document.getElementById('statDone').textContent=done;document.getElementById('reviewCountLabel').textContent=`${dueToday.length} hoje`;const reviewsBox=document.getElementById('todayReviews');reviewsBox.innerHTML=dueToday.length?dueToday.map(eventReviewHTML).join(''):'<div class="empty"><strong>Nenhuma revisão para hoje.</strong>As revisões futuras aparecerão aqui na data programada.</div>';const todays=studiesForDate(today);document.getElementById('studyCountLabel').textContent=`${todays.length} registro(s)`;document.getElementById('todayStudies').innerHTML=todays.length?todays.map(study=>studyHTML(study,{showActions:false})).join(''):'<div class="empty"><strong>Nenhum estudo registrado hoje.</strong>Veja a próxima matéria na aba Ciclo de estudos quando for estudar.</div>';const next=pending.filter(r=>r.date>today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,8);document.getElementById('upcomingReviews').innerHTML=next.length?next.map(r=>`<div class="event"><span class="event-mark review"></span><div class="event-main"><div class="event-title">${esc(subjectName(r.subjectId,r.subjectName))}${r.topic?' — '+esc(r.topic):''}</div><div class="event-meta">${fmtDate(r.date,{weekday:'short',day:'2-digit',month:'short',year:'numeric'})} · ${r.interval==null?'Revisão avulsa':`Revisão D+${r.interval}`}</div><div class="review-kind-row">${r.interval==null?'<span class="review-kind-chip avulsa">Avulsa</span>':r.postponedAt?'<span class="review-kind-chip postponed">Adiada</span>':'<span class="review-kind-chip normal">Programada</span>'}</div></div><span class="pill orange">Pendente</span></div>`).join(''):'<div class="empty"><strong>Sem revisões futuras.</strong>Conclua um estudo para criar a programação automática.</div>';renderSubjectPerformance();}
function renderCalendar(){
  const hint=document.getElementById('cycleCalendarHint');
  if(hint)hint.classList.toggle('hidden',calendarView!=='cycle');
  const switcher=document.querySelector('.calendar-view-switch');if(switcher)switcher.dataset.active=calendarView;
  document.querySelectorAll('.calendar-view-tab').forEach(button=>{
    const active=button.dataset.calendarView===calendarView;
    button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));
  });
  if(calendarView==='cycle')renderCycleCalendar();else renderReviewCalendar();
}
function calendarFrame(){
  const y=calendarMonth.getFullYear(),m=calendarMonth.getMonth();
  const monthLabel=calendarMonth.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});document.getElementById('monthTitle').textContent=monthLabel.charAt(0).toLocaleUpperCase('pt-BR')+monthLabel.slice(1);
  const first=new Date(y,m,1),offset=(first.getDay()+6)%7,days=new Date(y,m+1,0).getDate(),prevDays=new Date(y,m,0).getDate();
  return {y,m,offset,days,prevDays};
}
function renderReviewCalendar(){
  const {y,m,offset,days,prevDays}=calendarFrame();let cells='';
  for(let i=0;i<42;i++){
    let dayNum,dt,monthClass='';
    if(i<offset){dayNum=prevDays-offset+i+1;dt=new Date(y,m-1,dayNum);monthClass='outside'}
    else if(i>=offset+days){dayNum=i-offset-days+1;dt=new Date(y,m+1,dayNum);monthClass='outside'}
    else{dayNum=i-offset+1;dt=new Date(y,m,dayNum)}
    const iso=dateISO(dt),rs=state.reviews.filter(r=>r.date===iso);
    const done=rs.filter(r=>r.status==='done').length,pending=rs.filter(r=>r.status!=='done').length;
    const dots=rs.slice(0,7).map(r=>`<span class="dot subject-dot ${r.status==='done'?'review-done-dot':''} ${r.interval==null?'review-dot-avulsa':r.postponedAt?'review-dot-postponed':'review-dot-normal'}" style="background:${subjectColor(r.subjectId)}" title="${esc(subjectName(r.subjectId,r.subjectName))} · ${r.interval==null?'Avulsa':r.postponedAt?'Adiada':'Programada'}"></span>`).join('');
    cells+=`<button class="day ${monthClass} ${iso===selectedDate?'selected':''} ${iso===todayISO()?'today':''}" data-day="${iso}"><span class="day-num">${dayNum}</span><span class="day-dots">${dots}</span><span class="day-count">${pending?pending+' pendente(s)':done?done+' concluída(s)':''}</span></button>`;
  }
  document.getElementById('calendarGrid').innerHTML=cells;
  document.getElementById('agendaKicker').textContent='Revisões do dia';
  document.getElementById('addReviewForDay').classList.remove('hidden');
  renderSelectedAgenda();
}
function renderCycleCalendar(){
  const {y,m,offset,days,prevDays}=calendarFrame();let cells='';
  for(let i=0;i<42;i++){
    let dayNum,dt,monthClass='';
    if(i<offset){dayNum=prevDays-offset+i+1;dt=new Date(y,m-1,dayNum);monthClass='outside'}
    else if(i>=offset+days){dayNum=i-offset-days+1;dt=new Date(y,m+1,dayNum);monthClass='outside'}
    else{dayNum=i-offset+1;dt=new Date(y,m,dayNum)}
    const iso=dateISO(dt),blocks=cycleBlocksForDate(iso),labels=blocks.slice(0,2).map(block=>`<span class="cycle-day-label">Dia ${String(block.dayNumber||1).padStart(2,'0')}</span>`).join('');
    const completedIds=blocks.flatMap(block=>(block.subjects||[]).filter((id,index)=>state.studies.some(study=>study.source==='cycle'&&study.cycleBlockKey===block.key&&Number(study.cycleSlot)===index&&study.status==='done'))),dots=completedIds.slice(0,9).map(id=>`<span class="dot subject-dot" style="background:${subjectColor(id)}"></span>`).join('');
    const doneCount=blocks.reduce((sum,block)=>sum+state.studies.filter(study=>study.source==='cycle'&&study.cycleBlockKey===block.key&&study.status==='done').length,0);
    const expected=blocks.reduce((sum,block)=>sum+(block.subjects||[]).length,0);const dayStatus=blocks.length?(doneCount>=expected?'cycle-complete':'cycle-partial'):'';
    cells+=`<button class="day ${monthClass} ${blocks.length?'has-cycle':''} ${dayStatus} ${iso===selectedDate?'selected':''} ${iso===todayISO()?'today':''}" data-day="${iso}"><span class="day-num">${dayNum}</span>${labels}<span class="day-dots">${dots}</span>${blocks.length?`<span class="day-count">${doneCount}/${expected} concluídas</span>`:''}</button>`;
  }
  document.getElementById('calendarGrid').innerHTML=cells;
  document.getElementById('agendaKicker').textContent='Blocos efetivamente iniciados';
  document.getElementById('addReviewForDay').classList.add('hidden');
  renderSelectedAgenda();
}
function renderSelectedAgenda(){
  document.getElementById('selectedDateLabel').textContent=fmtDate(selectedDate,{weekday:'short',day:'2-digit',month:'long',year:'numeric'});
  const root=document.getElementById('selectedAgenda');
  if(calendarView==='cycle'){
    const blocks=cycleBlocksForDate(selectedDate);
    if(!blocks.length){root.innerHTML='<div class="empty"><strong>Este dia ainda não foi iniciado.</strong>O calendário do ciclo só preenche a data quando você registra a primeira matéria daquele bloco. Dias pulados não criam espaços vazios.</div>';return}
    root.innerHTML=blocks.map(block=>{
      const ids=Array.isArray(block.subjects)?block.subjects:[];
      const studies=state.studies.filter(study=>study.source==='cycle'&&study.cycleBlockKey===block.key&&study.status==='done');
      return `<div class="cycle-agenda-group"><div class="cycle-agenda-heading"><span class="pill blue">Dia ${String(block.dayNumber||1).padStart(2,'0')}</span><span class="subtle">${studies.length} de ${ids.length} sessões registradas</span></div>${ids.map((id,index)=>{
        const subject=state.subjects.find(item=>item.id===id);const matchedStudy=studies.find(study=>Number(study.cycleSlot)===index);const matched=!!matchedStudy;
        const undo=matchedStudy&&canUndoCycleStudy(matchedStudy)?`<button class="btn small tonal" data-action="undo-study" data-id="${matchedStudy.id}">Desfazer</button>`:'';
        return `<div class="cycle-agenda-card subject-colored" style="${subjectColorStyle(id)}"><span class="cycle-agenda-number">${index+1}</span><div class="event-main"><div class="event-title">${esc(subject?.name||'Matéria removida')}</div><div class="event-meta">Matéria ${index+1} do bloco</div></div><div class="cycle-agenda-status"><span class="pill ${matched?'green':'blue'}">${matched?'Registrada':'Prevista'}</span>${undo}</div></div>`;
      }).join('')}</div>`;
    }).join('');
    return;
  }
  const rs=reviewsForDate(selectedDate).sort((a,b)=>Number(a.interval||999)-Number(b.interval||999)||a.subjectName.localeCompare(b.subjectName,'pt-BR'));
  root.innerHTML=rs.length?`<div class="agenda-review-summary">${rs.filter(r=>r.status!=='done').length} pendente(s) · ${rs.filter(r=>r.status==='done').length} concluída(s)</div>${rs.map(eventReviewHTML).join('')}`:'<div class="empty"><strong>Nenhuma revisão nesta data.</strong>As revisões futuras aparecerão aqui quando estiverem agendadas.</div>';
}
function renderCycle(){
  const order=cycleOrder(),total=order.length,position=Math.max(0,Number(state.settings.cyclePosition)||0);
  const currentIndex=total?position%total:0,currentDayIndex=total?Math.floor(currentIndex/SESSIONS_PER_DAY):0;
  const dayCount=Math.ceil(total/SESSIONS_PER_DAY),currentDay=total?order.slice(currentDayIndex*SESSIONS_PER_DAY,(currentDayIndex+1)*SESSIONS_PER_DAY):[];
  const sessionLabel=total?`${String(currentIndex+1).padStart(2,'0')} / ${String(total).padStart(2,'0')}`:'—';
  document.getElementById('cycleSummary').innerHTML=`<div class="cycle-metrics"><div class="cycle-metric"><strong>3</strong><span>matérias por dia</span></div><div class="cycle-metric"><strong>${dayCount}</strong><span>dias no ciclo</span></div><div class="cycle-metric"><strong>${total}</strong><span>sessões no ciclo</span></div><div class="cycle-current-chip"><span>Você está na sessão</span><strong>${sessionLabel}</strong></div></div>`;
  document.getElementById('cycleRange').textContent='Sequência contínua';
  const plan=document.getElementById('cyclePlan');
  if(!total){plan.innerHTML='<div class="empty"><strong>O ciclo está vazio.</strong>Adicione matérias à sequência ou aumente suas frequências na aba Matérias.</div>'}
  else{
    const dayName=String(currentDayIndex+1).padStart(2,'0'),remaining=Math.max(0,SESSIONS_PER_DAY-(currentIndex%SESSIONS_PER_DAY));
    const todayDone=cycleSessionsOnDate(todayISO()),dailyLimit=todayDone>=SESSIONS_PER_DAY;
    const buttonText=dailyLimit?'Limite diário atingido':'Registrar próxima sessão';
    const pendingText=dailyLimit?'3 de 3 sessões concluídas hoje':`${remaining} sessão(ões) pendente(s) neste bloco`;
    plan.innerHTML=`<div class="cycle-feature-top"><div><span class="cycle-eyebrow">PRÓXIMO BLOCO · DIA ${dayName}</span><h4>Suas três matérias do dia</h4><span class="daily-progress-chip ${dailyLimit?'complete':''}">Hoje: ${todayDone}/3 sessões concluídas</span></div><div class="cycle-next-action"><strong>${pendingText}</strong><button class="btn primary" id="registerNextCycle" ${dailyLimit?'disabled aria-disabled="true" title="As três sessões de hoje já foram concluídas"':''}>${buttonText}</button></div></div><div class="current-day-grid">${currentDay.map((id,index)=>{const subject=state.subjects.find(item=>item.id===id);if(!subject)return '';const isCurrent=index===currentIndex%SESSIONS_PER_DAY;const blockMeta=currentCycleBlockMeta();const hasDone=state.studies.some(study=>study.source==='cycle'&&study.cycleBlockKey===blockMeta.key&&Number(study.cycleSlot)===index&&study.status==='done');return `<div class="current-day-card subject-colored ${isCurrent?'is-current':''} ${hasDone?'is-done':''}" style="${subjectColorStyle(id)}"><div class="current-day-card-top"><span class="current-day-slot">MATÉRIA ${index+1}</span><span class="pill green">Agora</span></div><h4>${esc(subject.name)}</h4><div class="current-day-card-foot">${hasDone?'Sessão registrada':isCurrent?'Próxima matéria da sequência':'Parte do bloco atual'}</div></div>`}).join('')}</div>`;
    const nextButton=document.getElementById('registerNextCycle');if(nextButton&&!dailyLimit)nextButton.addEventListener('click',openNextCycleStudy);
  }
  const addSelect=document.getElementById('cycleAddSubject');
  if(addSelect){const previous=addSelect.value;addSelect.innerHTML='<option value="">Adicionar matéria à sequência...</option>'+state.subjects.map(subject=>`<option value="${subject.id}">${esc(subject.name)} · peso ${countInOrder(order,subject.id)}</option>`).join('');if(state.subjects.some(subject=>subject.id===previous))addSelect.value=previous;}
  const editor=document.getElementById('cycleEditorList');
  if(editor){editor.innerHTML=total?order.map((id,index)=>{const subject=state.subjects.find(item=>item.id===id);if(!subject)return '';const day=Math.floor(index/SESSIONS_PER_DAY)+1,daySlot=(index%SESSIONS_PER_DAY)+1;return `<div class="cycle-order-row subject-colored" style="${subjectColorStyle(id)}" data-cycle-index="${index}" aria-label="Arraste para reordenar ${esc(subject.name)}"><span class="drag-handle" title="Segure e arraste para reposicionar" aria-label="Segurar e arrastar">⠿</span><span class="cycle-order-number">${String(index+1).padStart(2,'0')}</span><div class="cycle-order-name"><strong>${esc(subject.name)}</strong><span class="day-chip">Dia ${String(day).padStart(2,'0')} · ${daySlot}/3</span></div><button type="button" class="icon-button delete-subject-button cycle-delete-button" data-action="cycle-remove" data-index="${index}" aria-label="Remover esta sessão" title="Remover aparição">×</button></div>`}).join(''):'<div class="empty"><strong>Nenhuma sessão na sequência.</strong>Adicione uma matéria usando o seletor acima.</div>';}
  const count=document.getElementById('cycleEditorCount');if(count)count.textContent=`${total} sessões · ${dayCount} dias`;
  const editorPanel=document.getElementById('cycleEditorPanel'),toggle=document.getElementById('toggleCycleEditor');
  if(editorPanel&&toggle){editorPanel.classList.toggle('hidden',!cycleEditorOpen);toggle.setAttribute('aria-expanded',String(cycleEditorOpen));toggle.textContent=cycleEditorOpen?'Ocultar lista da sequência':'Mostrar lista da sequência';}
}
function renderSubjects(){
  document.getElementById('subjectCount').textContent=`${state.subjects.length} matérias`;
  const root=document.getElementById('subjectList'),toolbar=document.getElementById('subjectBulkToolbar'),toggle=document.getElementById('toggleSubjectManage'),head=document.getElementById('subjectListHead');
  if(toolbar)toolbar.classList.toggle('hidden',!subjectManageMode);
  if(toggle){toggle.textContent=subjectManageMode?'Concluir gerenciamento':'Gerenciar';toggle.setAttribute('aria-expanded',String(subjectManageMode));}
  if(head)head.classList.toggle('manage-mode',subjectManageMode);
  if(!state.subjects.length){root.innerHTML='<div class="empty"><strong>Nenhuma matéria cadastrada.</strong>Adicione suas disciplinas ao lado, uma por linha ou individualmente.</div>';updateSubjectBulkToolbar();return}
  root.innerHTML=state.subjects.map(subject=>{
    const checked=selectedSubjectIds.has(subject.id);
    return `<div class="subject-row subject-colored ${subjectManageMode?'manage-mode':''} ${checked?'selected-for-delete':''}" style="${subjectColorStyle(subject.id)}" data-subject="${subject.id}">
      ${subjectManageMode?`<label class="subject-select-wrap"><input type="checkbox" class="subject-select-checkbox" data-subject-select="${subject.id}" ${checked?'checked':''} aria-label="Selecionar ${esc(subject.name)}"></label>`:''}
      <div class="subject-title-wrap"><input aria-label="Nome da matéria" data-field="name" value="${esc(subject.name)}" /></div>
      <div class="subject-frequency-wrap"><input aria-label="Frequência no ciclo" data-field="frequency" type="number" min="0" max="30" value="${subject.frequency}" title="Quantidade de aparições em uma volta do ciclo"/></div>
      <button type="button" class="icon-button subject-menu-trigger" data-action="toggle-subject-menu" aria-label="Opções de ${esc(subject.name)}" aria-expanded="false" title="Opções da matéria">⋮</button>
      <div class="subject-menu hidden"><label>Cor da matéria<input class="subject-color-input" aria-label="Cor da matéria" type="color" data-field="color" value="${subject.color||defaultSubjectColor(subject.name)}"></label><span class="subject-color-hex">${(subject.color||defaultSubjectColor(subject.name)).toUpperCase()}</span><button type="button" class="subject-menu-delete" data-action="delete-subject" data-id="${subject.id}">Excluir matéria</button></div>
    </div>`
  }).join('');
  updateSubjectBulkToolbar();
}
function updateSubjectBulkToolbar(){
  const selected=selectedSubjectIds.size,all=state.subjects.length>0&&selected===state.subjects.length;
  const count=document.getElementById('selectedSubjectCount'),allInput=document.getElementById('selectAllSubjects'),deleteButton=document.getElementById('deleteSelectedSubjects');
  if(count)count.textContent=`${selected} selecionada(s)`;
  if(allInput){allInput.checked=all;allInput.indeterminate=selected>0&&!all;}
  if(deleteButton)deleteButton.disabled=selected===0;
}
function deleteSubjects(ids){
  const unique=[...new Set(ids)].filter(id=>state.subjects.some(subject=>subject.id===id));if(!unique.length)return;
  const names=unique.map(id=>subjectName(id));
  if(!confirm(unique.length===1?`Excluir a matéria “${names[0]}” do cadastro e remover suas aparições do ciclo? Estudos e revisões anteriores serão mantidos no histórico.`:`Excluir ${unique.length} matérias selecionadas e remover suas aparições do ciclo? Estudos e revisões anteriores serão mantidos no histórico.`))return;
  const removed=new Map(state.subjects.filter(subject=>unique.includes(subject.id)).map(subject=>[subject.id,subject.name]));
  state.subjects=state.subjects.filter(subject=>!unique.includes(subject.id));
  setCycleOrder(cycleOrder().filter(id=>!unique.includes(id)));
  state.studies.forEach(item=>{if(removed.has(item.subjectId))item.subjectName=removed.get(item.subjectId)});
  state.reviews.forEach(item=>{if(removed.has(item.subjectId))item.subjectName=removed.get(item.subjectId)});
  unique.forEach(id=>selectedSubjectIds.delete(id));save();renderSubjects();toast(`${unique.length} matéria(s) excluída(s); estudos e revisões anteriores preservados.`)
}
function renderSettings(){document.getElementById('interval1').value=state.settings.intervals[0]??1;document.getElementById('interval2').value=state.settings.intervals[1]??7;document.getElementById('interval3').value=state.settings.intervals[2]??30;const testDate=document.getElementById('testDate');if(testDate)testDate.value=state.settings.testDate||'';const effective=document.getElementById('effectiveDateLabel');if(effective)effective.textContent=state.settings.testDate?`Data simulada ativa: ${fmtDate(todayISO(),{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}`:`Usando a data do Chrome: ${fmtDate(todayISO(),{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}`;}
function render(){if(currentPage==='home')renderHome();if(currentPage==='calendar')renderCalendar();if(currentPage==='cycle')renderCycle();if(currentPage==='subjects')renderSubjects();if(currentPage==='settings')renderSettings();}
// Navegação e ações globais
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.go)));
const cancelStudyModal=()=>{
  cycleSessionMode=false;document.getElementById('studySubject').value='';document.getElementById('studySubjectDisplay').textContent='—';document.getElementById('cycleDateNote').classList.add('hidden');
  document.getElementById('studyModalTitle').textContent='Registrar próxima sessão';document.getElementById('studySubmit').textContent='Concluir sessão e avançar ciclo';closeModal('studyModal');
};
document.getElementById('closeStudy').addEventListener('click',cancelStudyModal);document.getElementById('cancelStudy').addEventListener('click',cancelStudyModal);
document.getElementById('studyDate').addEventListener('change',syncStudySubmitAvailability);

document.getElementById('closeReview').addEventListener('click',()=>closeModal('reviewModal'));document.getElementById('cancelReview').addEventListener('click',()=>closeModal('reviewModal'));
document.getElementById('addReviewForDay').addEventListener('click',()=>{if(!state.subjects.length){setPage('subjects');toast('Adicione pelo menos uma matéria primeiro.');return}document.getElementById('reviewDate').value=selectedDate;openModal('reviewModal')});
document.getElementById('studyForm').addEventListener('submit',e=>{
  e.preventDefault();
  if(!cycleSessionMode){toast('Use Registrar próxima sessão na guia Ciclo de estudos.');return}
  const payload={date:document.getElementById('studyDate').value,topic:document.getElementById('studyTopic').value,notes:document.getElementById('studyNotes').value};
  if(!payload.date){toast('Escolha a data da sessão.');return}
  const registered=registerCycleStudy(payload);if(!registered)return;
  cycleSessionMode=false;document.getElementById('studySubject').value='';document.getElementById('studySubjectDisplay').textContent='—';document.getElementById('cycleDateNote').classList.add('hidden');
  document.getElementById('studyModalTitle').textContent='Registrar próxima sessão';document.getElementById('studySubmit').textContent='Concluir sessão e avançar ciclo';closeModal('studyModal');e.target.reset();
});
document.getElementById('reviewForm').addEventListener('submit',e=>{e.preventDefault();const id=document.getElementById('reviewSubject').value;const s=state.subjects.find(x=>x.id===id);if(!s)return;state.reviews.push({id:uid(),subjectId:id,subjectName:s.name,topic:document.getElementById('reviewTopic').value.trim(),date:document.getElementById('reviewDate').value,interval:null,status:'pending',createdAt:todayISO()});save();closeModal('reviewModal');e.target.reset();toast('Revisão agendada.');render()});
document.getElementById('prevMonth').addEventListener('click',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1);renderCalendar()});document.getElementById('nextMonth').addEventListener('click',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1);renderCalendar()});document.getElementById('todayMonth').addEventListener('click',()=>{const d=parseDate(todayISO());calendarMonth=new Date(d.getFullYear(),d.getMonth(),1);selectedDate=todayISO();renderCalendar()});
document.querySelectorAll('.calendar-view-tab').forEach(button=>button.addEventListener('click',()=>{
  if(calendarView===button.dataset.calendarView)return;
  calendarView=button.dataset.calendarView;
  if(calendarView==='cycle'){
    const firstBlock=Object.values(state.settings.cycleCalendarDays||{}).filter(block=>block.date).sort((a,b)=>a.date.localeCompare(b.date))[0];
    selectedDate=firstBlock?.date||todayISO();const d=parseDate(selectedDate);calendarMonth=new Date(d.getFullYear(),d.getMonth(),1);
  }
  const layout=document.querySelector('.calendar-layout');layout?.classList.remove('calendar-view-changing');void layout?.offsetWidth;layout?.classList.add('calendar-view-changing');
  renderCalendar();
  requestAnimationFrame(()=>requestAnimationFrame(()=>layout?.classList.remove('calendar-view-changing')));
}));
document.getElementById('toggleCycleEditor').addEventListener('click',()=>{cycleEditorOpen=!cycleEditorOpen;renderCycle()});
document.getElementById('cycleAddSession').addEventListener('click',()=>{const id=document.getElementById('cycleAddSubject').value;if(!id){toast('Selecione uma matéria para adicionar à sequência.');return}openCycleFitDialog(id);});
function animateCycleReflow(container,mutate){
  const before=new Map([...container.querySelectorAll('.cycle-order-row')].map(el=>[el,el.getBoundingClientRect()]));
  mutate();
  for(const [el,rect] of before){if(!el.isConnected)continue;const next=el.getBoundingClientRect(),dy=rect.top-next.top;if(Math.abs(dy)>1){el.style.transition='none';el.style.transform=`translateY(${dy}px)`;requestAnimationFrame(()=>{el.style.transition='transform 180ms cubic-bezier(.2,.8,.2,1)';el.style.transform='';});}}
}
function finishCyclePointerDrag(commit){
  if(!cycleDragState)return;
  const drag=cycleDragState;cycleDragState=null;
  document.removeEventListener('pointermove',moveCyclePointerDrag);document.removeEventListener('pointerup',endCyclePointerDrag);document.removeEventListener('pointercancel',cancelCyclePointerDrag);
  drag.ghost.remove();
  if(commit&&drag.placeholder.parentNode){
    const targetIndex=[...drag.container.children].indexOf(drag.placeholder);
    const order=cycleOrder();const [moved]=order.splice(drag.fromIndex,1);const insertion=Math.max(0,Math.min(order.length,targetIndex));order.splice(insertion,0,moved);
    drag.placeholder.remove();setCycleOrder(order);save();renderCycle();
  }else{drag.placeholder.remove();renderCycle();}
}
function moveCyclePointerDrag(event){
  if(!cycleDragState)return;const drag=cycleDragState;
  drag.ghost.style.transform=`translate(${event.clientX-drag.offsetX-drag.startLeft}px,${event.clientY-drag.offsetY-drag.startTop}px)`;
  const bounds=drag.container.getBoundingClientRect(),edge=42;
  if(event.clientY<bounds.top+edge)drag.container.scrollTop-=14;
  else if(event.clientY>bounds.bottom-edge)drag.container.scrollTop+=14;
  const rows=[...drag.container.querySelectorAll('.cycle-order-row')];let before=null;
  for(const row of rows){const rect=row.getBoundingClientRect();if(event.clientY<rect.top+rect.height/2){before=row;break}}
  if(before&&before!==drag.placeholder.nextElementSibling){animateCycleReflow(drag.container,()=>drag.container.insertBefore(drag.placeholder,before));}
  else if(!before&&drag.placeholder!==drag.container.lastElementChild){animateCycleReflow(drag.container,()=>drag.container.appendChild(drag.placeholder));}
  event.preventDefault();
}
function endCyclePointerDrag(){finishCyclePointerDrag(true)}
function cancelCyclePointerDrag(){finishCyclePointerDrag(false)}
document.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('.drag-handle');if(!handle||event.button!==0)return;
  const row=handle.closest('.cycle-order-row');if(!row)return;
  const container=row.parentElement;if(!container)return;
  event.preventDefault();const fromIndex=Number(row.dataset.cycleIndex),rect=row.getBoundingClientRect();
  const placeholder=document.createElement('div');placeholder.className='cycle-drop-placeholder';placeholder.style.height=`${rect.height}px`;
  const ghost=row.cloneNode(true);ghost.classList.add('cycle-drag-ghost');ghost.style.width=`${rect.width}px`;ghost.style.left=`${rect.left}px`;ghost.style.top=`${rect.top}px`;ghost.style.transform=`translate(0,0)`;document.body.appendChild(ghost);
  row.replaceWith(placeholder);
  cycleDragState={container,row,placeholder,ghost,fromIndex,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,startLeft:rect.left,startTop:rect.top};
  document.addEventListener('pointermove',moveCyclePointerDrag,{passive:false});document.addEventListener('pointerup',endCyclePointerDrag,{once:true});document.addEventListener('pointercancel',cancelCyclePointerDrag,{once:true});
});
function refreshBulkEntryColor(row){
  const name=row.querySelector('.bulk-subject-name').value.trim();
  const manual=row.querySelector('.bulk-manual-color').checked;
  const colorInput=row.querySelector('.bulk-color-picker');
  const colorHex=row.querySelector('.bulk-color-hex');
  const color=manual?colorInput.value:defaultSubjectColor(name||'Matéria');
  row.querySelector('.bulk-color-swatch').style.background=color;
  if(!manual){colorInput.value=color;colorHex.value=color.toUpperCase();}
  row.style.setProperty('--entry-color',color);
}
function addBulkEntryRow(focus=true){
  const root=document.getElementById('bulkEntryList');
  const row=document.createElement('div');row.className='bulk-entry-row';row.innerHTML=`<div class="bulk-entry-main"><input class="bulk-subject-name" type="text" autocomplete="off" placeholder="Nome da matéria" aria-label="Nome da matéria"><span class="bulk-color-swatch" aria-hidden="true"></span></div><div class="bulk-entry-color-tools"><label class="bulk-manual-toggle"><input type="checkbox" class="bulk-manual-color"> Personalizar cor</label><div class="bulk-manual-color-fields hidden"><input type="color" class="bulk-color-picker" value="#64748b" aria-label="Escolher cor"><input type="text" class="bulk-color-hex" value="#64748B" maxlength="7" spellcheck="false" aria-label="Código hexadecimal da cor"></div></div><button type="button" class="icon-button bulk-remove-entry" aria-label="Remover linha" title="Remover linha">×</button>`;
  root.appendChild(row);refreshBulkEntryColor(row);
  if(focus)row.querySelector('.bulk-subject-name').focus();
  return row;
}
function setupBulkEntries(){
  const root=document.getElementById('bulkEntryList');root.innerHTML='';addBulkEntryRow(false);
  root.addEventListener('input',event=>{const row=event.target.closest('.bulk-entry-row');if(!row)return;if(event.target.matches('.bulk-subject-name'))refreshBulkEntryColor(row);if(event.target.matches('.bulk-color-hex')){const v=event.target.value.trim();if(/^#[0-9a-fA-F]{6}$/.test(v)){row.querySelector('.bulk-color-picker').value=v;refreshBulkEntryColor(row)}}});
  root.addEventListener('change',event=>{const row=event.target.closest('.bulk-entry-row');if(!row)return;if(event.target.matches('.bulk-manual-color')){row.querySelector('.bulk-manual-color-fields').classList.toggle('hidden',!event.target.checked);refreshBulkEntryColor(row)}if(event.target.matches('.bulk-color-picker')){row.querySelector('.bulk-color-hex').value=event.target.value.toUpperCase();refreshBulkEntryColor(row)}});
  root.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('.bulk-subject-name')){event.preventDefault();const row=addBulkEntryRow(true);row.querySelector('.bulk-subject-name').focus()}});
  root.addEventListener('click',event=>{const button=event.target.closest('.bulk-remove-entry');if(!button)return;const rows=root.querySelectorAll('.bulk-entry-row');if(rows.length===1){const row=rows[0];row.querySelector('.bulk-subject-name').value='';row.querySelector('.bulk-manual-color').checked=false;row.querySelector('.bulk-manual-color-fields').classList.add('hidden');refreshBulkEntryColor(row)}else button.closest('.bulk-entry-row').remove()});
  document.getElementById('addBulkEntry').addEventListener('click',()=>addBulkEntryRow(true));
}
setupBulkEntries();
document.getElementById('bulkForm').addEventListener('submit',e=>{
  e.preventDefault();const rows=[...document.querySelectorAll('.bulk-entry-row')];const entries=rows.map(row=>({name:row.querySelector('.bulk-subject-name').value.trim(),color:row.querySelector('.bulk-manual-color').checked?row.querySelector('.bulk-color-picker').value:defaultSubjectColor(row.querySelector('.bulk-subject-name').value.trim())})).filter(item=>item.name);
  const ids=[];for(const item of entries){const id=addSubject(item.name,0,item.color);if(id)ids.push(id)}
  if(!ids.length){toast('Digite ao menos uma matéria nova. Nomes já cadastrados são ignorados.');return}
  save();const root=document.getElementById('bulkEntryList');root.innerHTML='';addBulkEntryRow(false);renderSubjects();pendingFitQueue=ids.slice(1);openCycleFitDialog(ids[0]);
  toast(`${ids.length} matéria(s) adicionada(s). Escolha como integrar cada uma ao ciclo.${entries.length>ids.length?' Nomes repetidos foram ignorados.':''}`);
});
document.getElementById('closeCycleFit').addEventListener('click',keepFitSubjectInactive);
document.getElementById('fitLeaveInactive').addEventListener('click',keepFitSubjectInactive);
document.getElementById('fitAppendBtn').addEventListener('click',appendFitSubjectToEnd);
document.getElementById('fitBalanceBtn').addEventListener('click',()=>document.getElementById('cycleFitRemovals').scrollIntoView({behavior:'smooth',block:'center'}));
document.getElementById('applyBalancedCycle').addEventListener('click',applyBalancedFit);
document.getElementById('cycleFitFrequency').addEventListener('change',renderCycleFitChoices);
document.getElementById('cycleFitRemovals').addEventListener('change',event=>{const input=event.target.closest('[data-fit-remove]');if(!input)return;fitRemovalChoices[input.dataset.fitRemove]=Math.max(0,Number(input.value)||0);renderCycleFitChoices()});
document.getElementById('saveSettings').addEventListener('click',()=>{const vals=[1,2,3].map(i=>Number(document.getElementById('interval'+i).value));if(vals.some(n=>!Number.isInteger(n)||n<1||n>365)){toast('Use intervalos inteiros entre 1 e 365 dias.');return}state.settings.intervals=vals;save();toast('Configurações salvas. Afetam os próximos estudos registrados.')});
document.getElementById('applyTestDate').addEventListener('click',()=>{const value=document.getElementById('testDate').value;if(!value){toast('Escolha uma data para ativar o modo de teste.');return}testDateOverride=value;state.settings.testDate=value;save();selectedDate=value;const d=parseDate(value);calendarMonth=new Date(d.getFullYear(),d.getMonth(),1);renderSettings();render();toast(`Data de teste aplicada: ${fmtDate(value,{day:'2-digit',month:'long',year:'numeric'})}.`)});
document.getElementById('clearTestDate').addEventListener('click',()=>{testDateOverride='';state.settings.testDate='';save();selectedDate=todayISO();const d=parseDate(todayISO());calendarMonth=new Date(d.getFullYear(),d.getMonth(),1);renderSettings();render();toast('Data do Chrome restaurada.')});
document.getElementById('exportData').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='backup-revisa-'+todayISO()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup exportado.')});
document.getElementById('importButton').addEventListener('click',()=>document.getElementById('importFile').click());document.getElementById('importFile').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const reader=new FileReader();reader.onload=()=>{try{const x=JSON.parse(reader.result);if(!x||!Array.isArray(x.subjects)||!Array.isArray(x.studies)||!Array.isArray(x.reviews)||!x.settings)throw new Error('Formato inválido');if(!confirm('Importar este backup substituirá os dados atuais. Deseja continuar?'))return;state={...blankState(),...x,subjects:Array.isArray(x.subjects)?x.subjects:[],studies:Array.isArray(x.studies)?x.studies:[],reviews:Array.isArray(x.reviews)?x.reviews:[],settings:{...blankState().settings,...x.settings}};testDateOverride=state.settings.testDate||'';if(Number(state.settings.cycleVersion||0)<3)upgradeToContinuousCycle(state);if(Number(state.settings.cycleVersion||0)<5)applyDefaultCycle(state,true);state.subjects=state.subjects.map(subject=>({...subject,id:subject.id||uid(),name:String(subject.name||'Matéria')}));state.settings.cycleStartDate=state.settings.cycleStartDate||todayISO();reconcileCycleState(state);rebuildCycleCalendarDays(state);save();render();toast('Backup importado com sucesso.')}catch(err){toast('Arquivo inválido ou incompatível.')}e.target.value=''};reader.readAsText(f)});
document.getElementById('resetData').addEventListener('click',()=>{if(confirm('Tem certeza? Todas as matérias, estudos e revisões serão apagados deste navegador.')){state=blankState();testDateOverride='';save();selectedDate=todayISO();const now=parseDate(todayISO());calendarMonth=new Date(now.getFullYear(),now.getMonth(),1);render();toast('Dados apagados.')}});
// Gerenciamento coletivo de matérias
 document.getElementById('toggleSubjectManage').addEventListener('click',()=>{subjectManageMode=!subjectManageMode;selectedSubjectIds.clear();renderSubjects()});
 document.getElementById('cancelSubjectManage').addEventListener('click',()=>{subjectManageMode=false;selectedSubjectIds.clear();renderSubjects()});
 document.getElementById('deleteSelectedSubjects').addEventListener('click',()=>deleteSubjects([...selectedSubjectIds]));

// Delegação de eventos dos cartões, calendário e matérias
document.addEventListener('click',e=>{
  const day=e.target.closest('[data-day]');if(day){selectedDate=day.dataset.day;renderCalendar();return}
  const btn=e.target.closest('[data-action]');
  if(!btn){if(!e.target.closest('.subject-menu')){document.querySelectorAll('.subject-menu').forEach(menu=>menu.classList.add('hidden'));document.querySelectorAll('.subject-menu-trigger').forEach(trigger=>trigger.setAttribute('aria-expanded','false'));}return}
  const {action,id}=btn.dataset;
  if(action==='toggle-subject-menu'){const row=btn.closest('.subject-row'),menu=row?.querySelector('.subject-menu'),open=menu&&!menu.classList.contains('hidden');document.querySelectorAll('.subject-menu').forEach(item=>item.classList.add('hidden'));document.querySelectorAll('.subject-menu-trigger').forEach(item=>item.setAttribute('aria-expanded','false'));if(menu&&!open){menu.classList.remove('hidden');btn.setAttribute('aria-expanded','true')}return}
  if(action==='done-review')completeReview(id);
  if(action==='undo-review')undoReview(id);
  if(action==='snooze-review')postponeReview(id,Number(btn.dataset.days)||1);
  if(action==='undo-postpone')undoPostpone(id);
  if(action==='delete-review')deleteAvulsaReview(id);
  if(action==='done-study')completeStudy(id);
  if(action==='undo-study')undoStudy(id);
  if(action==='cycle-remove')removeCycleSession(Number(btn.dataset.index));
  if(action==='delete-subject')deleteSubjects([id]);
});
document.addEventListener('change',e=>{
  if(e.target.id==='selectAllSubjects'){if(e.target.checked)state.subjects.forEach(subject=>selectedSubjectIds.add(subject.id));else selectedSubjectIds.clear();renderSubjects();return}
  const selectBox=e.target.closest('[data-subject-select]');if(selectBox){if(selectBox.checked)selectedSubjectIds.add(selectBox.dataset.subjectSelect);else selectedSubjectIds.delete(selectBox.dataset.subjectSelect);updateSubjectBulkToolbar();const row=selectBox.closest('.subject-row');if(row)row.classList.toggle('selected-for-delete',selectBox.checked);return}
  const row=e.target.closest('.subject-row');if(!row)return;const subject=state.subjects.find(item=>item.id===row.dataset.subject);if(!subject)return;
  const field=e.target.dataset.field;
  if(field==='name'){
    const name=e.target.value.trim();if(!name){e.target.value=subject.name;toast('O nome não pode ficar vazio.');return}
    if(state.subjects.some(item=>item.id!==subject.id&&normalizeSubjectName(item.name)===normalizeSubjectName(name))){e.target.value=subject.name;toast('Já existe uma matéria com esse nome.');return}
    subject.name=name;state.studies.filter(item=>item.subjectId===subject.id).forEach(item=>item.subjectName=name);state.reviews.filter(item=>item.subjectId===subject.id).forEach(item=>item.subjectName=name);
  }
  if(field==='color'){subject.color=e.target.value;const hex=row.querySelector('.subject-color-hex');if(hex)hex.textContent=e.target.value.toUpperCase();save();render();return}
  if(field==='frequency'){
    const frequency=Number(e.target.value);if(!Number.isInteger(frequency)||frequency<0||frequency>30){e.target.value=subject.frequency;toast('A frequência deve ser um inteiro entre 0 e 30.');return}
    setSubjectFrequency(subject.id,frequency);
  }
  save();render();
});
// Inicialização
if(!storageAvailable){const tag=document.querySelector('.local-tag');tag.textContent='⚠ Armazenamento bloqueado';tag.style.background='#fff2e3';tag.style.color='#9a5c17'}
const startupDate=parseDate(todayISO());calendarMonth=new Date(startupDate.getFullYear(),startupDate.getMonth(),1);selectedDate=todayISO();
render();
})();