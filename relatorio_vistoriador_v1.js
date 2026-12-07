/* Download autenticado. Nunca inclui ordens de outro vistoriador. */
(()=>{
 const add=document.getElementById('new');if(!add)return;
 const button=document.createElement('button');button.type='button';button.id='dailyReport';button.className='daily-report-button';
 button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 2h8l4 4v16H6zM14 2v5h4"/><path d="M3 12h18v7H3z" fill="white"/><text x="5" y="17" fill="currentColor" stroke="none" font-size="6" font-weight="700">PDF</text></svg><span>RELATÓRIO DIÁRIO</span>';
 add.after(button);
 const style=document.createElement('style');style.textContent='.daily-report-button{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:12px;background:#fff;color:#101010;border:1px solid #101010;font-size:17px;min-height:54px}.daily-report-button svg{width:28px;height:30px;color:#C9232C}.daily-report-dialog{box-sizing:border-box;width:min(520px,calc(100% - 24px));max-height:90dvh;overflow:auto;border:1px solid #DED8DC;border-top:4px solid #C9232C;border-radius:16px;padding:24px;color:#1A1A1A;background:#fff}.daily-report-dialog::backdrop{background:#10101080}.daily-report-dialog h2{font-size:24px;margin:0 0 8px}.daily-report-dialog p{line-height:1.5}.daily-report-dialog label{font-size:16px;margin-top:16px}.daily-report-dialog input{width:100%;min-width:0;min-height:50px}.daily-report-actions{display:flex;gap:12px;margin-top:24px}.daily-report-actions button{flex:1;min-width:0}.daily-report-dialog [role=status]{font-size:14px;line-height:1.5}';document.head.append(style);
 const dialog=document.createElement('dialog');dialog.className='daily-report-dialog';dialog.id='dailyReportDialog';dialog.setAttribute('aria-labelledby','dailyReportTitle');
 dialog.innerHTML='<form><h2 id="dailyReportTitle">Relatório diário</h2><p>Selecione o período das suas ordens de serviço.</p><label for="reportStart">Data Inicial</label><input id="reportStart" type="date" required><label for="reportEnd">Data Final</label><input id="reportEnd" type="date" required><p role="status" aria-live="polite"></p><div class="daily-report-actions"><button type="button" data-close>Cancelar</button><button type="submit" class="primary">Gerar PDF</button></div></form>';document.body.append(dialog);
 const form=dialog.querySelector('form'),start=dialog.querySelector('#reportStart'),end=dialog.querySelector('#reportEnd'),message=dialog.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
 button.onclick=()=>{const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());start.value=today;end.value=today;message.textContent='';dialog.showModal()};
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 form.onsubmit=async event=>{
  event.preventDefault();if(!form.reportValidity())return;
  if(start.value>end.value){message.textContent='Data Inicial deve ser anterior ou igual à Data Final.';start.focus();return}
  submit.disabled=true;message.textContent='Gerando relatório...';
  try{
   const response=await fetch(API_BASE+'/api/minhas-os/relatorio.pdf?'+new URLSearchParams({inicio:start.value,fim:end.value}),{headers:{Authorization:'Bearer '+authToken},cache:'no-store'});
   if(!response.ok){let data={};try{data=await response.json()}catch(_){}if(response.status===401)dialog.close();throw Error(data.erro||'Não foi possível gerar o relatório.')}
   if(!response.headers.get('Content-Type')?.includes('application/pdf'))throw Error('O servidor não retornou um PDF. Tente novamente.');
   const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='relatorio-vistorias-'+start.value+'_'+end.value+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);message.textContent='PDF gerado. Confira os downloads do aparelho.';
  }catch(error){message.textContent=error.message}finally{submit.disabled=false}
 };
})();
