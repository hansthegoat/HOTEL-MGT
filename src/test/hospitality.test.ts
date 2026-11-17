import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { calculateKpis, guestStats, renderTemplate, smsCount, mergeTags, mergeValues, hospitalityApi, portalToken, reportData } from '@/lib/hospitality';
import { getReservations, type Reservation } from '@/lib/mock-data';
import { canVisit } from '@/lib/operations';
import { getFinance, resetFinance, openMockGateway } from '@/lib/finance';
const stay = (patch: Partial<Reservation> = {}): Reservation => ({id:'test',code:'SC-TEST',guest:'Ama',phone:'+233245123398',email:'ama@example.com',unitId:'101',checkIn:new Date('2026-11-01T00:00:00'),checkOut:new Date('2026-11-05T00:00:00'),status:'Checked Out',total:1920,balance:0,arrivalTime:'15:00',adults:1,source:'Direct',...patch});
describe('Guest message rendering',()=>{
  it('resolves every supported merge tag',()=>{
    const values = Object.fromEntries(mergeTags.map(k=>[k,`value-${k}`]));
    expect(renderTemplate(mergeTags.map(k=>`{{${k}}}`).join('|'),values)).toBe(mergeTags.map(k=>`value-${k}`).join('|'));
  });
  it('rejects unknown or unresolved tags',()=>{
    expect(()=>renderTemplate('{{bank_account}}',{})).toThrow('Unknown merge tag');
    expect(()=>renderTemplate('{{amount_due}}',{})).toThrow('Missing merge value');
  });
  it('counts GSM-7 extension characters as two units',()=>{
    expect(smsCount('A'.repeat(160)).parts).toBe(1);
    expect(smsCount('A'.repeat(161)).parts).toBe(2);
    expect(smsCount('^{}').units).toBe(6);
    expect(smsCount('é').encoding).toBe('GSM-7');
  });
  it('uses UCS-2 limits for non-GSM characters',()=>{
    expect(smsCount('漢'.repeat(70)).parts).toBe(1);
    expect(smsCount('漢'.repeat(71)).parts).toBe(2);
    expect(smsCount('漢').encoding).toBe('UCS-2');
  });
  it('derives amount due from the finance folio',()=>{
    const r=getReservations()[0];if(!r)throw Error('Missing fixture');
    const f=getFinance();f.folios[r.id]={charges:500,balance:125.25,writtenOff:0};
    expect(mergeValues(r.id)['amount_due']).toBe('GHS 125.25');
    resetFinance();
  });
});
describe('Guest aggregates and KPIs',()=>{
  it('aggregates completed stays only',()=>{
    const result=guestStats([stay(),stay({id:'future',status:'Confirmed'}),stay({id:'no-show',status:'No-show'})]);
    expect(result.stays).toBe(1);expect(result.nights).toBe(4);expect(result.spend).toBe(1920);expect(result.average).toBe(480);expect(result.cancellationRate).toBeCloseTo(100/3);
  });
  it('computes occupied room nights, ADR, RevPAR, revenue and ALOS',()=>{
    const result=calculateKpis([stay()],2,new Date('2026-11-01T00:00:00'),new Date('2026-11-04T00:00:00'));
    expect(result.occupancy).toBe(50);expect(result.adr).toBe(480);expect(result.revpar).toBe(240);expect(result.revenue).toBe(1920);expect(result.alos).toBe(4);
  });
  it('clips stays to report dates and excludes unpaid/no-show nights',()=>{
    const result=calculateKpis([stay(),stay({status:'No-show'}),stay({status:'Pending Payment'})],2,new Date('2026-11-03T00:00:00'),new Date('2026-11-04T00:00:00'));
    expect(result.nights).toBe(2);expect(result.revenue).toBe(960);expect(result.occupancy).toBe(50);
  });
  it('handles an empty period without NaN',()=>{
    expect(calculateKpis([],2,new Date('2026-11-01'),new Date('2026-11-02'))).toEqual({occupancy:0,adr:0,revpar:0,revenue:0,alos:0,nights:0});
  });
  it('limits CRM to Reception/Manager/Owner and hides reports',()=>{
    for(const role of ['Reception','Manager','Owner'] as const)expect(canVisit(role,'/guests/G-001')).toBe(true);
    for(const role of ['Housekeeping','Maintenance','Finance/Admin'] as const)expect(canVisit(role,'/guests')).toBe(false);
    // Reports is a skeleton (NOT_YET_BUILT): nobody can open it until it is rebuilt on Supabase.
    for(const role of ['Reception','Housekeeping','Maintenance','Finance/Admin','Manager','Owner'] as const)expect(canVisit(role,'/reports')).toBe(false);
  });
  it('keeps posted tax invoice totals and Ghana rates unchanged',()=>{
    const data=reportData('2026-01-01','2026-12-31','Owner');
    expect(data.tax.length).toBeGreaterThan(0);
    const row=data.tax[0];if(!row)throw Error('Missing tax fixture');
    expect(row.vat/row.net).toBeCloseTo(.15);expect(row.nhil/row.net).toBeCloseTo(.025);expect(row.getfund/row.net).toBeCloseTo(.025);expect(row.tourism/row.net).toBeCloseTo(.01);
    expect(row.net+row.vat+row.nhil+row.getfund+row.tourism).toBeCloseTo(row.total);
  });
});
describe('Mock guest actions',()=>{
  beforeEach(()=>{vi.useFakeTimers();resetFinance();});
  afterEach(()=>{resetFinance();vi.useRealTimers();});
  it('rejects operational roles reading guest records',async()=>{
    await expect(hospitalityApi.read('Housekeeping')).rejects.toThrow('restricted');
  });
  it('disallows manager template changes',async()=>{
    await expect(hospitalityApi.saveTemplate({id:'booking',name:'Booking',subject:'Hello',preview:'Hello',body:'Hi',sms:'Hi'},'Manager')).rejects.toThrow('Owner');
  });
  it('requires a valid portal capability and reads only its reservation',async()=>{
    const read=hospitalityApi.portal(portalToken('r10'));await vi.advanceTimersByTimeAsync(350);
    expect((await read).reservation.id).toBe('r10');
    const invalid=expect(hospitalityApi.portal('not-a-token')).rejects.toThrow('invalid');await vi.advanceTimersByTimeAsync(350);await invalid;
  });
  it('writes registration and reads it back through the portal',async()=>{
    const token=portalToken('r10');const save=hospitalityApi.register(token,{arrival:'16:00',companions:'Kojo Mensah',requests:'Extra towels',document:'passport.pdf'});await vi.advanceTimersByTimeAsync(350);await save;
    const read= hospitalityApi.portal(token);await vi.advanceTimersByTimeAsync(350);
    expect((await read).registration?.requests).toBe('Extra towels');
  });
  it('adds receipt messages only after the mock gateway confirms',async()=>{
    const before= hospitalityApi.communications('Owner');await vi.advanceTimersByTimeAsync(350);const count=(await before).outbox.filter(m=>m.template==='Payment Received / Receipt').length;
    openMockGateway('PR-003','Success','Manager');expect(getFinance().requests.find(q=>q.id==='PR-003')?.status).toBe('Viewed');
    await vi.advanceTimersByTimeAsync(3000);
    const after=hospitalityApi.communications('Owner');await vi.advanceTimersByTimeAsync(350);
    expect((await after).outbox.filter(m=>m.template==='Payment Received / Receipt').length).toBe(count+1);
  });
});