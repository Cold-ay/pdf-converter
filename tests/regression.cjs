const { chromium } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip');
const assert = require('node:assert/strict');
const path = require('node:path');

require('./server.cjs').withSite(async url => {
 const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
 try {
 const page = await browser.newPage();
 const errors=[];
 page.on('console', msg=>{if(msg.type()==='error') console.error('Browser:',msg.text());});
 page.on('pageerror', e=>errors.push(e.message));
 await page.goto(url);
 await page.waitForFunction(()=>typeof processWordToPdf==='function' && typeof docx!=='undefined');
 await page.evaluate(()=>{
   document.getElementById('word-engine').value='preview';
   window.alerts=[]; window.alert=message=>alerts.push(message);
   window.results=[];
   window.showSingleDownload=(blob,name)=>results.push({blob,name});
   window.resultBytes=async()=>new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(results.at(-1).blob);});
 });
 const run = async (fn, arg) => {
   await page.evaluate(fn,arg);
   assert.deepEqual(await page.evaluate(()=>alerts), [], 'Unexpected conversion error');
   assert.equal(await page.locator('#workspace-error').isVisible(), false, await page.locator('#workspace-error').textContent());
   return PDFDocument.load(Buffer.from(await page.evaluate(()=>resultBytes()),'base64'));
 };
 // A tall PNG must fit fully on A4, while Fit Image must use image dimensions.
 let pdf=await run(async()=>{
   const c=document.createElement('canvas'); c.width=100;c.height=1000;
   const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,100,1000);
   ctx.fillStyle='blue';ctx.fillRect(0,900,100,100);
   window.testImage=new File([await new Promise(r=>c.toBlob(r))],'tall.PNG',{type:'image/png'});
   await runConversion(()=>processImgToPdf([testImage]));
 });
 assert.equal(pdf.getPageCount(),1);
 assert.ok(Math.abs(pdf.getPage(0).getHeight()-841.89)<0.1);
 // Check bottom marker survived by rendering the actual output.
 assert.equal(await page.evaluate(async()=>{
   const p=await openPdf({data:await results.at(-1).blob.arrayBuffer()});
   const pg=await p.getPage(1),vp=pg.getViewport({scale:1});
   const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;
   const ctx=c.getContext('2d');await pg.render({canvasContext:ctx,viewport:vp}).promise;
   const pixel=ctx.getImageData(Math.floor(c.width/2),c.height-20,1,1).data;
   return pixel[2]>200 && pixel[0]<50;
 }),true);
 pdf=await run(async()=>{
   document.getElementById('page-size-select').value='fit';
   await runConversion(()=>processImgToPdf([testImage]));
 });
 assert.deepEqual(pdf.getPage(0).getSize(),{width:75,height:750});
 console.log('PASS tall image clipping and image-sized pages');

 // Exercise mixed page sizes, owner-only encryption, password spaces and decryption.
 const source=await PDFDocument.create();source.addPage([612,792]).drawText('Portrait');source.addPage([842,595]).drawText('Landscape');
 const bytes=Array.from(await source.save());
 await page.evaluate(async bytes=>{
   window.sourceFile=new File([Uint8Array.from(bytes)],'mixed.PDF',{type:'application/pdf'});
   await runConversion(()=>processEncryptPdf(sourceFile,' secret '));
   window.encryptedFile=new File([results.at(-1).blob],'encrypted.pdf');
   window.promptForPassword=async()=> ' secret ';
 },bytes);
 pdf=await run(async()=>{await runConversion(()=>processUnlockPdf(encryptedFile));});
 assert.equal(pdf.getPageCount(),2);
 assert.deepEqual(pdf.getPage(0).getSize(),{width:612,height:792});
 assert.deepEqual(pdf.getPage(1).getSize(),{width:842,height:595});
 pdf=await run(async()=>{
   const d=new jspdf.jsPDF({encryption:{userPassword:'',ownerPassword:'owner-secret'},unit:'pt',format:[400,500]});
   d.text('Owner encrypted content',20,30);
   const file=new File([d.output('blob')],'owner.pdf');
   await runConversion(()=>processUnlockPdf(file));
 });
 assert.equal(pdf.getPageCount(),1);
 assert.deepEqual(pdf.getPage(0).getSize(),{width:400,height:500});
 console.log('PASS password round trip, owner-only unlock and original page dimensions');

 const zip=new JSZip();
 zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 zip.file('word/document.xml',`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="FF0000"/><w:sz w:val="40"/></w:rPr><w:t>Styled heading</w:t></w:r></w:p><w:tbl><w:tblPr><w:tblW w:w="4000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>Left cell</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Right cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Second page</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`);
 const docxBytes=Array.from(await zip.generateAsync({type:'uint8array'}));
 pdf=await run(async bytes=>{
   window.wordSnapshots=[];
   const capture=window.html2canvas;
   window.html2canvas=async(element,options)=>{
     wordSnapshots.push({text:element.textContent,width:element.getBoundingClientRect().width,html:element.innerHTML});
     const canvas=await capture(element,options);
     if (!window.wordPreview) window.wordPreview=canvas.toDataURL('image/png');
     return canvas;
   };
   await runConversion(()=>processWordToPdf(new File([Uint8Array.from(bytes)],'layout.DOCX')));
 },docxBytes);
 assert.equal(pdf.getPageCount(),2);
 for(const pg of pdf.getPages()) {assert.ok(Math.abs(pg.getWidth()-612)<1);assert.ok(Math.abs(pg.getHeight()-792)<1);}
 const snapshots=await page.evaluate(()=>wordSnapshots);
 assert.match(snapshots[0].html,/text-align: center/);
 assert.match(snapshots[0].html,/rgb\(255, 0, 0\)/);
 assert.match(snapshots[0].html,/<table/);
 assert.match(snapshots[1].text,/Second page/);
 assert.equal(await page.evaluate(()=>document.querySelectorAll('#word-render-stage iframe').length),0);
 require('node:fs').mkdirSync(path.resolve(__dirname,'../test-results'),{recursive:true});
 require('node:fs').writeFileSync(path.resolve(__dirname,'../test-results/word-page.png'),Buffer.from((await page.evaluate(()=>wordPreview)).split(',')[1],'base64'));
 console.log('PASS Word formatting, table, explicit page break, Letter size and cleanup');
 pdf=await run(async()=>{await runConversion(()=>processMergePdf([sourceFile,sourceFile]));});
 assert.equal(pdf.getPageCount(),4);
 assert.deepEqual(pdf.getPage(3).getSize(),{width:842,height:595});
 await page.evaluate(async()=>{
   document.getElementById('fmt-select').value='tiff';
   await runConversion(()=>processPdfToImg(sourceFile));
 });
 assert.equal(await page.locator('#gallery-grid img').count(),2);
 assert.equal(await page.evaluate(()=>outputUrls.size),2);
 await page.evaluate(()=>resetUI());
 assert.equal(await page.evaluate(()=>outputUrls.size),0);
 await page.evaluate(async()=>{await runConversion(()=>processWordToPdf(new File(['invalid'],'broken.docx')));});
 assert.equal(await page.locator('#workspace-error').isVisible(),true);
 assert.equal(await page.evaluate(()=>document.querySelectorAll('#word-render-stage iframe').length),0);
 await page.evaluate(()=>{alerts=[];});
 const longDocument=(await zip.file('word/document.xml').async('string')).replace('<w:body>', '<w:body>'+ '<w:p><w:r><w:t>Long paragraph requiring pagination</w:t></w:r></w:p>'.repeat(100));
 zip.file('word/document.xml',longDocument);
 await page.evaluate(async bytes=>{
   await runConversion(()=>processWordToPdf(new File([Uint8Array.from(bytes)],'long.docx')));
 },Array.from(await zip.generateAsync({type:'uint8array'})));
 assert.match(await page.locator('#workspace-error').textContent(),/automatic pagination/);
 assert.equal(await page.evaluate(()=>document.querySelectorAll('#word-render-stage iframe').length),0);
 await page.evaluate(()=>{alerts=[];});
 console.log('PASS lossless merge, TIFF export, URL cleanup, invalid DOCX recovery and pagination limit');
 await page.evaluate(()=>{
   switchMode('merge-pdf');addQueueFiles([new File(['x'],'<img src=x onerror=alert(1)>.PDF')]);
 });
 assert.equal(await page.locator('#merge-file-list img').count(),0);
 assert.match(await page.locator('#merge-file-list').textContent(),/<img/);
 assert.equal(await page.evaluate(async()=>{
   const before=currentMode;
   await runConversion(async()=>{switchMode('word-to-pdf');});
   return currentMode===before;
 }),true);
 assert.deepEqual(errors,[]);
 console.log('PASS literal filenames and mode-change guard');
 } finally {await browser.close();}
}).catch(error=>{console.error(error);process.exitCode=1;});
