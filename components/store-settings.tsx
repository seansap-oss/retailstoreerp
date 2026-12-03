import { Plus, Trash2 } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { Catalog } from '@/lib/model';
import { defaultClub, emptySocials, storeBranches } from '@/lib/store-settings';

const socialLabels = { instagram: 'Instagram profile', facebook: 'Facebook page', youtube: 'YouTube channel' };
type Branch = NonNullable<Catalog['footer']['branches']>[number];

export default function StoreSettings({draft,setDraft}: {draft: Catalog; setDraft: Dispatch<SetStateAction<Catalog>>}) {
  const branches = draft.footer.branches ?? storeBranches;
  const socials = draft.footer.socials ?? emptySocials;
  const club = draft.club ?? defaultClub;
  function updateBranch(id: string, changes: Partial<Branch>) {
    setDraft(current=>({...current,footer:{...current.footer,branches:(current.footer.branches ?? storeBranches).map(branch=>branch.id===id ? {...branch,...changes} : branch)}}));
  }
  function updateClub(changes: Partial<typeof club>) {
    setDraft(current=>({...current,club:{...defaultClub,...current.club,...changes}}));
  }
  return <div className="stack">
    <section className="form-card stack"><h2>Storefront</h2>
      <div className="form-grid">{(['address','phone','email','notice'] as const).map(field => <label key={field}>{({address:'Store area',phone:'Phone',email:'Email',notice:'Site notice'})[field]}
        <input value={draft.footer[field]} onChange={event=>setDraft(current=>({...current,footer:{...current.footer,[field]:event.target.value}}))}/></label>)}</div>
      <label className="check"><input type="checkbox" checked={draft.showStock ?? true} onChange={event=>setDraft(current=>({...current,showStock:event.target.checked}))}/> Show stock status and low-stock counts on product pages</label>
      <p className="fine-print">The status follows stock and reorder levels per size in Retail.</p>
    </section>
    <section className="form-card stack"><h2>Branches and hours</h2>
      {branches.map(branch=><fieldset className="stack setting-group" key={branch.id}><legend>{branch.name}</legend>
        <div className="form-grid"><label>Branch name<input value={branch.name} onChange={event=>updateBranch(branch.id,{name:event.target.value})}/></label>
          <label>Store hours<input value={branch.hours} onChange={event=>updateBranch(branch.id,{hours:event.target.value})}/></label>
          <label>Address<input value={branch.address} onChange={event=>updateBranch(branch.id,{address:event.target.value})}/></label>
          <label>Google Maps directions link<input type="url" value={branch.mapUrl} onChange={event=>updateBranch(branch.id,{mapUrl:event.target.value})} placeholder="Paste a Maps share or directions link"/></label>
        </div>
        <button className="button danger" onClick={()=>setDraft(current=>({...current,footer:{...current.footer,branches:(current.footer.branches ?? storeBranches).filter(item=>item.id!==branch.id)}}))}><Trash2 size={16}/> Remove branch</button>
      </fieldset>)}
      <button className="button" onClick={()=>setDraft(current=>({...current,footer:{...current.footer,branches:[...(current.footer.branches ?? storeBranches),{id:crypto.randomUUID(),name:'New branch',address:'',hours:'',mapUrl:''}]}}))}><Plus size={16}/> Add branch</button>
    </section>
    <section className="form-card stack"><h2>Social links</h2>
      <div className="form-grid">{(['instagram','facebook','youtube'] as const).map(name=><label key={name}>{socialLabels[name]}<input type="url" placeholder="https://" value={socials[name]} onChange={event=>setDraft(current=>({...current,footer:{...current.footer,socials:{...(current.footer.socials ?? emptySocials),[name]:event.target.value}}}))}/></label>)}</div>
    </section>
    <section className="form-card stack"><h2>Discount Club</h2>
      <label className="check"><input type="checkbox" checked={club.enabled} onChange={event=>updateClub({enabled:event.target.checked})}/> Enable Discount Club</label>
      <div className="form-grid">
        <label>Qualifying paid purchase (₹)<input type="number" min="0" step=".01" value={club.minimum/100} onChange={event=>updateClub({minimum:Math.round(Number(event.target.value)*100)})}/></label>
        <label>Next purchase discount (%)<input type="number" min="1" max="100" step="1" value={club.percent} onChange={event=>updateClub({percent:Number(event.target.value)})}/></label>
        {(['earlyAccess','publicAccess'] as const).map(field=><label key={field}>{field==='earlyAccess' ? 'Christmas member access (IST)' : 'Christmas public access (IST)'}
          <input type="datetime-local" value={club[field].slice(0,16)} onChange={event=>updateClub({[field]:event.target.value ? event.target.value+'+05:30' : ''})}/></label>)}
      </div>
      <p className="fine-print">In Coupons, enable early access on the Christmas offer that should follow these dates.</p>
    </section>
  </div>;
}
