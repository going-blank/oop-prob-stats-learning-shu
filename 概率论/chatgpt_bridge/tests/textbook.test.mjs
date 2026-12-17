import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = name => JSON.parse(readFileSync(new URL('../../data/'+name+'.json', import.meta.url)));
const search = vm.runInNewContext(readFileSync(new URL('../gas/Code.gs',import.meta.url),'utf8')+'\nsearch');
test('教材定义优先于真题，摘要包含公式及出处',()=>{
  for (const [query,id,fragment] of [
    ['t分布','L06_01','\\frac{X}{\\sqrt{Y/n}}'],
    ['指数分布','L02_02','P.45'],
    ['二项分布','L02_01','b(n,p)'],
    ['条件概率','L01_02','P(AB)/P(A)'],
  ]) {
    const [hit]=search({query,limit:1},read);
    assert.equal(hit.id,id);
    assert.ok(hit.excerpt.includes(fragment),hit.excerpt);
  }
});
test('教材 P.171 例题及 SUPP-12 用同一二次不等式',()=>{
  function limits(n,k,digits) {
    const a=n+1.96**2,b=-(2*k+1.96**2),c=k*k/n;
    return [-1,1].map(sign=>((-b+sign*Math.sqrt(b*b-4*a*c))/(2*a)).toFixed(digits));
  }
  assert.deepEqual(limits(100,60,2),['0.50','0.69']);
  assert.equal(read('questions').questions.find(q=>q.id==='SUPP-12').answer,'('+limits(400,360,4).join(', ')+')');
});
test('教材卡片的印刷页、标签和 PDF 页一致',()=>{
  for(const {id,ref} of read('flashcards').cards){
    if(ref?.kind!=='textbook'||ref.printed_page>220) continue;
    assert.equal(ref.page,ref.printed_page+15,id);
    const page=ref.label.match(/P\.(\d+)/);
    if(page) assert.equal(Number(page[1]),ref.printed_page,id);
  }
});
test('全部教材检索词均返回对应印刷页和完整公式，不跨章或覆盖指定资料类型',()=>{
  const cache = new Map();
  const load = key => {
    if (!cache.has(key)) cache.set(key,read(key));
    return cache.get(key);
  };
  const {stages}=load('curriculum');
  for (const stage of stages) for (const lesson of stage.lessons) {
    assert.ok(lesson.textbook_formulas.length);
    for (const f of lesson.textbook_formulas) {
      assert.ok(f.printed_page>=1 && f.printed_page<=220 && ![191,210].includes(f.printed_page));
      for (const query of f.terms) {
        const [hit]=search({query,limit:1},load);
        assert.equal(hit?.id,lesson.id,query);
        assert.equal(hit.excerpt,'浙大五版 P.'+f.printed_page+' · '+f.terms[0]+' '+f.text,query);
      }
    }
  }
  for (const [query,page] of [['t 分布的定义',143],['学生氏分布',143],['F分布',144],['卡方分布',141],['t 检验',187],['双样本 t 检验',193],['配对 t 检验',190],['比例置信区间',171]]) {
    assert.ok(search({query},load)[0].excerpt.startsWith('浙大五版 P.'+page+' '),query);
  }
  assert.ok(search({query:'t分布',stage:'08'},load).every(x=>x.stage==='08'||x.stage===undefined));
  assert.equal(search({query:'t分布',scopes:['questions']},load)[0].scope,'questions');
});
test('题号关联到有效的同章摘要，章节摘要有出处',()=>{
  const {digests,question_map}=read('digests');
  for (const d of digests) assert.match(d.one_liner,/P\.\d+/,d.id);
  for (const q of read('questions').questions) {
    assert.equal(digests.find(d=>d.id===question_map[q.id])?.stage,q.stage,q.id);
  }
  assert.equal(question_map['2022-2023-春-A-Q1-05'],'d_ch6_04');
});
test('未明示指数分布参数约定的两道原卷题，兼容尺度和率',()=>{
  const app=readFileSync(new URL('../../assets/app.js',import.meta.url),'utf8');
  const check=vm.runInNewContext(app.slice(app.indexOf('function normalizeMathExprInput('),app.indexOf('function getProbRubric('))+'\ncheckProbBlankMatch');
  for (const paper of ['A','B']) {
    const q=read('questions').questions.find(x=>x.id==='2015-2016-春-'+paper+'-Q2-06');
    assert.equal(q.has_official_answer,false);
    for(const input of ['xbar','1/xbar','\\bar{x}','1/\\bar{x}']) assert.equal(check(input,q.blanks[0]).status,'ok',input);
    assert.equal(check('xbar+1',q.blanks[0]).status,'bad');
  }
});
