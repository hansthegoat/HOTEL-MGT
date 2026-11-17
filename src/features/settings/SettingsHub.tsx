import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Building, BedDouble, Shapes, Wallet, Receipt, ShieldCheck, Clock, CheckCircle, CreditCard, Globe, Bell, Lock, ArrowRight, Search } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { PageHeader } from '@/components/shared/PageHeader';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/shared/Skeleton';
import { ErrorAlert } from '@/components/shared/ErrorAlert';
import { useConfiguration } from './use-configuration';
import { ConfigEmpty } from '@/components/settings/Primitives';
export const settingsSections=[
 {key:'property',title:'Property',description:'Name, address, timezone, contacts',icon:Building},
 {key:'units',title:'Units',description:'11 units configured',icon:BedDouble},
 {key:'unit-types',title:'Unit Types',description:'3 categories',icon:Shapes},
 {key:'rates',title:'Rates',description:'Nightly, weekly, monthly tiers',icon:Wallet},
 {key:'taxes',title:'Taxes',description:'VAT, NHIL, GETFund, Tourism Levy',icon:Receipt},
 {key:'policies',title:'Policies',description:'Cancellation, deposit, age',icon:ShieldCheck},
 {key:'business-day',title:'Business Day',description:'Close time 03:00',icon:Clock},
 {key:'approvals',title:'Approvals',description:'Refund, discount, dual thresholds',icon:CheckCircle},
 {key:'payment-methods',title:'Payment Methods',description:'MoMo, Card, Bank Transfer',icon:CreditCard},
 {key:'sources',title:'Sources',description:'Direct, Phone, Walk-in, External',icon:Globe},
 {key:'notifications',title:'Notifications',description:'6 templates configured',icon:Bell},
 {key:'security',title:'Security',description:'MFA policy, session timeouts',icon:Lock},
 ] as const;
export function SettingsHub(){const [search,setSearch]=useState('');const q=useConfiguration();const shown=settingsSections.filter(s=>`${s.title} ${s.description}`.toLowerCase().includes(search.toLowerCase()));return <><PageHeader title="Settings" subtitle={`Configuration for ${String(q.data?.sections['identity']?.at(-1)?.value['name']??'Megalos Charis Inn')}`} actions={<div className="relative"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground"/><Input aria-label="Search settings" placeholder="Search settings…" className="w-full pl-9 sm:w-64" value={search} onChange={e=>setSearch(e.target.value)}/></div>}/>{q.isError?<ErrorAlert message="Settings could not be loaded." onRetry={()=>q.refetch()}/>:<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{q.isPending?Array.from({length:12},(_,i)=><Skeleton key={i} className="h-[182px]"/>):shown.map(s=>{const change=q.data?.audit.find(e=>e.reference===s.key);return <Link key={s.key} to={`/settings/${s.key}`} className="group flex min-h-[182px] flex-col rounded-lg border border-border bg-card p-6 transition-colors hover:bg-hover/40 hover:shadow-sm"><div className="flex items-center justify-between"><s.icon className="size-5 text-muted-foreground" strokeWidth={1.5}/><ArrowRight className="size-4 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" strokeWidth={1.5}/></div><h2 className="mt-4 text-sm font-medium">{s.title}</h2><p className="mt-1 text-xs text-muted-foreground">{s.key==='units'?`${q.data?.units.length} units configured`:s.key==='unit-types'?`${q.data?.types.length} categories`:s.description}</p><p className="mt-auto pt-4 text-[11px] text-muted-foreground">Last changed <span className="num">{formatDistanceToNow(new Date(change?.at??'2026-10-28T10:00:00Z'),{addSuffix:true})}</span> by {change?.actor??'Ama Owusu'}</p></Link>;})}</div>}{!q.isPending&&!shown.length&&<ConfigEmpty title={`No settings match '${search}'`} clear={()=>setSearch('')}/>}<div className="mt-8 flex gap-4 border-t border-border pt-5"><Button asChild variant="ghost"><Link to="/staff">Staff & Access</Link></Button><Button asChild variant="ghost"><Link to="/audit">Audit Log</Link></Button></div></>;}
