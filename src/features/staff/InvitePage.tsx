import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field } from '@/components/operations/Primitives';
import { PageHeader } from '@/components/shared/PageHeader';
import { getStaff } from '@/lib/auth';
import { inviteStaff, today, roleNames } from '@/lib/configuration';
import { useConfigAction } from '@/features/settings/use-configuration';
import { useUnsaved } from '@/components/settings/Primitives';
const schema=z.object({name:z.string().trim().min(2,'Enter a full name.'),email:z.string().email('Enter a valid email.'),roleId:z.string().refine(v=>v!=='Owner','Owner cannot be invited.'),start:z.string().min(10,'Choose a start date.'),notes:z.string()});
export function InvitePage(){const navigate=useNavigate();const a=useConfigAction();const [error,setError]=useState('');const form=useForm<z.infer<typeof schema>>({resolver:zodResolver(schema),defaultValues:{name:'',email:'',roleId:'Reception',start:today(),notes:''}});useUnsaved(form.formState.isDirty);return <div className="mx-auto max-w-[560px]"><p className="mb-5 text-xs text-muted-foreground"><Link to="/staff" className="text-accent">Staff & Access</Link> / Invite</p><PageHeader title="Invite staff"/><form onSubmit={form.handleSubmit(async values=>{try{const result=await a.run(()=>inviteStaff(values,getStaff().role),'Invitation prepared · mock email delivery');if(result&&typeof result==='object'&&'id'in result)navigate({to:'/staff/$id',params:{id:String(result.id)}});}catch(e){setError(e instanceof Error?e.message:'Invite failed.');}})} className="space-y-5">{[{key:'name',label:'Full name',type:'text'},{key:'email',label:'Email',type:'email'},{key:'start',label:'Start date',type:'date'}].map(f=><Field key={f.key} label={f.label}><Input type={f.type} {...form.register(f.key as 'name'|'email'|'start')}/>{form.formState.errors[f.key as 'name'|'email'|'start']&&<span className="text-xs text-danger">{form.formState.errors[f.key as 'name'|'email'|'start']?.message}</span>}</Field>)}<Field label="Role"><select className="h-10 rounded-md border border-border bg-card px-3" {...form.register('roleId')}>{roleNames.filter(r=>r!=='Owner').map(r=><option value={r} key={r}>{r==='Finance/Admin'?'Finance':r}</option>)}</select></Field><Field label="Notes (optional)"><Textarea {...form.register('notes')}/></Field><p className="text-xs text-muted-foreground">The new staff member must set a password and complete MFA if required before first login. Invitations are recorded in this phase; email delivery is connected in Phase 7.</p>{error&&<p role="alert" className="text-danger">{error}</p>}<footer className="flex justify-end gap-2 border-t border-border pt-4"><Button asChild variant="ghost"><Link to="/staff">Cancel</Link></Button><Button type="submit" disabled={a.busy||getStaff().role!=='Owner'}>{a.busy?'Sending…':'Send invite'}</Button></footer></form></div>;}
