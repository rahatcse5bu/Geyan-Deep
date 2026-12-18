const {chromium}=require('playwright-core')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const batches=[{_id:'b',name:'Evening',classLevel:9},{_id:'c',name:'Morning',classLevel:10}]
const students=Array.from({length:84},(_,i)=>({_id:String(i),name:['রিনা আক্তার','নুসরাত জাহান','Tariq Hasan','মোঃ আব্দুর রহমান','Ayesha Akter','Md Abdullah','তাসনিম বিনতে রহমান','Sadia Khan','Faisal Karim','Nafisa Jahan','নাজমুল হোসেন','অদ্রিকা চক্রবর্তী','S'.repeat(90)][i]||'Student '+(i+1),code:1001+i,guardianName:i%2?'আব্দুল করিম':'Rahim Uddin',guardianPhone:'8801712345678',phone:i%3?'':'8801812345678',marked:i%5?20:0,attended:i%5?18:0,batch:batches[i%2]}))
const results={exam:{title:'English Grammar · সাপ্তাহিক পরীক্ষা',endsAt:'2020-01-01T00:00:00Z',questions:[],batches:['b','c']},attempts:students.slice(0,70).map((student,i)=>({_id:student._id,student,submittedAt:'2019-12-30',score:100-Math.floor(i/2),graded:true,answers:[]})),missing:students.slice(70),total:100}
results.attempts.push({_id:'guest',guestName:'Guest Candidate',guestPhone:'8801512345678',submittedAt:'2019-12-30',score:0,graded:true,answers:[]})
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const page=await browser.newPage({viewport:{width:375,height:812}})
 page.setDefaultTimeout(15000)
 page.on('console',msg=>console.log(msg.text().slice(0,150)))
 page.on('pageerror',e=>console.log(e.message))
 await page.route('**/api/**',async route=>{
 const path=new URL(route.request().url()).pathname
 await route.fulfill({json:path==='/api/students'?students:path==='/api/batches'?batches:results})
 })
 async function download(label,name){
 const [d]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:label,exact:true}).click()])
 const path=__dirname+'/'+name+'.pdf'
 await d.saveAs(path)
 const text=execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'})
 console.log(d.suggestedFilename(),text.split('\f').length-1,'pages')
 return text
 }
 await page.goto('http://127.0.0.1:3200/students')
 const all=await download('Download PDF','students')
 assert(all.includes('1084')&&all.includes('1001')&&all.includes('01712345678'))
 await page.selectOption('select[aria-label="Batch"]','b')
 await page.fill('input[type=search]','Tariq')
 const filtered=await download('Download PDF','filtered')
 assert(filtered.includes('1003')&&!filtered.includes('1001')&&!filtered.includes('1002'))
 await page.fill('input[type=search]','ZZZ')
 assert(await page.getByRole('button',{name:'Download PDF'}).isDisabled())
 await page.goto('http://127.0.0.1:3200/exams/1/results')
 const final=await download('All results PDF','final')
 assert(final.includes('Final')&&final.includes('Absent')&&final.includes('Guest Candidate')&&!final.includes('01712345678'))
 results.attempts[0].graded=false
 results.attempts[1].submittedAt=null
 results.exam.endsAt='2099-01-01T00:00:00Z'
 await page.reload()
 const partial=await download('All results PDF','partial')
 assert(partial.includes('Provisional')&&partial.includes('To mark')&&partial.includes('Writing now')&&partial.includes('Not started'))
 console.log('PDF checks passed')
 }finally{await browser.close()}
})()
