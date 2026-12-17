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
    assert.ok(hit.excerpt.includes(JSON.stringify(fragment).slice(1,-1)),hit.excerpt);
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
