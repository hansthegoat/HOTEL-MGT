import { beforeEach, describe, expect, it } from 'vitest';
import { getConfiguration, resetConfiguration, saveSection, saveRate, saveTiers, savePermissions, staffCommand, inviteStaff, issueMockReauth, ReauthLimiter, activeVersion, computeRefundApproval, sectionValue, scopedAudit, today, canEditSection } from '@/lib/configuration';
beforeEach(resetConfiguration);
describe('Configuration hostile controls',()=>{
 it('rejects free text cancellation policies',()=>{expect(()=>saveTiers('14 days full refund' as never,today(),'Owner')).toThrow();});
 it('rejects changing a past rate',()=>{const r=getConfiguration().rates[0]?.at(-1)?.value;if(!r)throw Error('Missing rate');expect(()=>saveRate({...r,effective:'2026-01-01',nightly:1},'Owner')).toThrow('Past');expect(activeVersion(getConfiguration().rates[0]??[],'2026-11-12')?.value.nightly).toBe(480);});
 it('requires reauthentication for tax changes',()=>{expect(()=>saveSection('taxes',{...sectionValue('taxes'),vat:14},today(),'Owner')).toThrow('Re-authentication');});
 it('rejects manager refund limit above dual approval threshold',()=>{expect(()=>saveSection('refunds',{...sectionValue('refunds'),manager:2001,dual:2000},today(),'Owner')).toThrow('Manager limit');});
 it('locks Reception refund approval',()=>{expect(()=>savePermissions('Reception',['refund.approve'],'Owner','save permissions',issueMockReauth('Owner'))).toThrow('not available');});
 it('returns detached read-only audit records',()=>{const read=scopedAudit('Owner');read.splice(0);expect(getConfiguration().audit).toHaveLength(28);});
 it('rejects inviting another Owner',()=>{expect(()=>inviteStaff({name:'New Owner',email:'owner@example.com',roleId:'Owner',start:today(),notes:''},'Owner')).toThrow('Owner cannot');});
 it('rejects self suspension',()=>{expect(()=>staffCommand('U-001','suspend','Owner',{reason:'Security review',phrase:'suspend'})).toThrow('Self-suspension');});
 it('locks for thirty seconds after three failures',()=>{const limiter=new ReauthLimiter();limiter.attempt(false,0);limiter.attempt(false,1);limiter.attempt(false,2);expect(limiter.attempt(true,30001)).toBe(false);expect(limiter.attempt(true,30002)).toBe(true);});
 it('manager edits only rates and sources',()=>{expect(canEditSection('Manager','rates')).toBe(true);expect(canEditSection('Manager','sources')).toBe(true);expect(canEditSection('Manager','taxes')).toBe(false);expect(canEditSection('Finance/Admin','rates')).toBe(false);});
 it('audits each changed capability and invalidates sessions',()=>{const r=getConfiguration().roles.find(r=>r.id==='Reception');if(!r)throw Error('Missing role');savePermissions(r.id,r.permissions.filter(c=>c!=='reservations.create'),'Owner','save permissions',issueMockReauth('Owner'));expect(getConfiguration().staff.find(s=>s.id==='U-003')?.sessions).toHaveLength(0);expect(getConfiguration().audit[0]?.before).toEqual({'reservations.create':true});});
 it('uses effective-dated refund thresholds',()=>{saveSection('refunds',{...sectionValue('refunds'),manager:600},'2099-01-01','Owner');expect(computeRefundApproval(501,10000)).toBe('Owner');expect(computeRefundApproval(501,10000,'2099-01-01')).toBe('None');});
});
