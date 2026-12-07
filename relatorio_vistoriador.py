"""PDF por período, limitado às ordens do usuário autenticado."""
from datetime import date,datetime,timedelta,timezone
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape
import continuidade_operador

TZ=timezone(timedelta(hours=-3))

def records(con,user,start,end,catalog):
    try: first=date.fromisoformat(start);last=date.fromisoformat(end)
    except (ValueError,TypeError): raise ValueError('Informe Data Inicial e Data Final válidas.') from None
    if first>last: raise ValueError('Data Inicial deve ser anterior ou igual à Data Final.')
    clients=catalog.get('clients',[])
    result=[]
    for item in continuidade_operador.history(con,user,limit=None):
        try:
            sent=datetime.fromisoformat((item.get('enviada_em') or '').replace('Z','+00:00'))
            if sent.tzinfo is None: sent=sent.replace(tzinfo=TZ)
            day=sent.astimezone(TZ).date()
        except ValueError: continue
        if not first<=day<=last: continue
        client=next((c for c in clients if str(c.get('id_interno'))==str(item.get('cliente_id'))),None)
        customer=(client or {}).get('fantasy') or item.get('cliente_nome') or '—'
        if item.get('pagamento_os')=='FATURADO':
            condition='Faturado'+(' · '+client['period'] if client and client.get('period') else '')
        else:
            labels={p.get('key'):p.get('label') for p in catalog.get('paymentConditions',[])}
            methods=list(dict.fromkeys(labels.get(p.get('forma')) or str(p.get('forma') or '').replace('_',' ') for p in item.get('pagamentos') or []))
            condition='À vista'+(' · '+' / '.join(methods) if methods else '')
        result.append({**item,'dia':day,'cliente_exibicao':customer,'condicao_exibicao':condition})
    return sorted(result,key=lambda x:(x['enviada_em'],x['id']))

def pdf(rows,user,start,end):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4,landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,Table,TableStyle
    from reportlab.lib.utils import ImageReader
    root=Path(__file__).parent/'assets/fonts'
    for name,file in [('AVBody','auto-visao-font-1.ttf'),('AVTitle','auto-visao-font-4.ttf')]:
        if name not in pdfmetrics.getRegisteredFontNames():pdfmetrics.registerFont(TTFont(name,str(root/file)))
    body=ParagraphStyle('cell',fontName='AVBody',fontSize=8,leading=11,textColor=colors.HexColor('#1A1A1A'))
    head=ParagraphStyle('head',parent=body,fontName='AVTitle',textColor=colors.white)
    title=ParagraphStyle('title',parent=body,fontName='AVTitle',fontSize=19,leading=24)
    def p(value,style=body):return Paragraph(escape(str(value or '—')),style)
    def money(cents):return 'R$ '+f'{int(cents or 0)/100:,.2f}'.replace(',','X').replace('.',',').replace('X','.')
    out=BytesIO();doc=SimpleDocTemplate(out,pagesize=landscape(A4),leftMargin=24,rightMargin=24,topMargin=112,bottomMargin=32,title='Relatório diário de vistorias',author='Auto Visão')
    period=date.fromisoformat(start).strftime('%d/%m/%Y')+' a '+date.fromisoformat(end).strftime('%d/%m/%Y')
    metadata=Table([[p('UNIDADE',head),p('VISTORIADOR',head),p('PERÍODO',head)],
      [p(user.get('unidade_nome')),p(user.get('vistoriador_nome')),p(period+' · '+str(len(rows))+' ordens')]],colWidths=[doc.width*.3,doc.width*.34,doc.width*.36])
    metadata.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#151415')),('BACKGROUND',(0,1),(-1,1),colors.HexColor('#F6F4F5')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),10),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]))
    content=[metadata,Spacer(1,16)]
    headers=['DATA','Nº OS','CLIENTE','MARCA / MODELO','PLACA','VALOR TOTAL','COND. PAGAMENTO','VISTORIADOR']
    data=[[p(x,head) for x in headers]]
    for row in rows:
        data.append([p(x) for x in [row['dia'].strftime('%d/%m/%Y'),row['id_interno'],row['cliente_exibicao'],' / '.join(filter(None,[row.get('marca'),row.get('modelo')])),row.get('placa'),money(row.get('total_centavos')),row['condicao_exibicao'],row.get('vistoriador')]])
    if not rows:data.append([p('Nenhuma ordem no período.')]+[p('') for _ in range(7)])
    weights=[72,62,140,130,62,75,110,148];width=sum(weights)
    table=Table(data,colWidths=[doc.width*w/width for w in weights],repeatRows=1,hAlign='LEFT')
    table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#101010')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),7),('RIGHTPADDING',(0,0),(-1,-1),7),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#F6F4F5')]),('LINEBELOW',(0,0),(-1,0),2,colors.HexColor('#C9232C')),('LINEBELOW',(0,1),(-1,-1),.4,colors.HexColor('#DED8DC'))]))
    total_style=ParagraphStyle('total',parent=title,textColor=colors.white,fontSize=16,leading=22)
    totals=Table([[p('TOTAL DO PERÍODO',head),p(money(sum(int(r.get('total_centavos') or 0) for r in rows)),total_style)]],colWidths=[doc.width*.7,doc.width*.3])
    totals.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),colors.HexColor('#151415')),('LINEBEFORE',(0,0),(0,0),4,colors.HexColor('#ED3237')),('VALIGN',(0,0),(-1,-1),'MIDDLE'),('LEFTPADDING',(0,0),(-1,-1),12),('TOPPADDING',(0,0),(-1,-1),12),('BOTTOMPADDING',(0,0),(-1,-1),12)]))
    content.extend([table,Spacer(1,12),totals])
    def footer(canvas,doc):
        page_width,page_height=landscape(A4)
        canvas.saveState()
        canvas.setFillColor(colors.HexColor('#ED3237'));canvas.roundRect(24,page_height-94,doc.width,68,8,fill=1,stroke=0)
        logo=ImageReader(str(Path(__file__).parent/'assets/brand/logo-auto-visao-branco.png'))
        iw,ih=logo.getSize();logo_width=145;canvas.drawImage(logo,40,page_height-76,width=logo_width,height=logo_width*ih/iw,mask='auto')
        canvas.setFillColor(colors.white);canvas.setFont('AVTitle',22);canvas.drawString(220,page_height-55,'RELATÓRIO DIÁRIO')
        canvas.setFont('AVBody',9);canvas.drawString(220,page_height-74,'PRÉ-LAUDO · OPERAÇÃO  |  '+period)
        canvas.setStrokeColor(colors.HexColor('#ED3237'));canvas.line(24,27,page_width-24,27)
        canvas.restoreState()
        canvas.setFont('AVBody',8);canvas.setFillColor(colors.HexColor('#656565'));canvas.drawString(24,14,'Auto Visão · Emitido em '+datetime.now(TZ).strftime('%d/%m/%Y %H:%M'));canvas.drawRightString(landscape(A4)[0]-24,14,'Página '+str(doc.page))
    doc.build(content,onFirstPage=footer,onLaterPages=footer)
    return out.getvalue()
