"""Exercise stable atlas scene operations in OBS LuaJIT without touching OBS scenes."""
import importlib.util,json,pathlib,sys
spec=importlib.util.spec_from_file_location('obs_lua',pathlib.Path(__file__).with_name('obs-lua.py'));host=importlib.util.module_from_spec(spec);spec.loader.exec_module(host)
def literal(value):
 if value is None:return 'nil'
 if value is True:return 'true'
 if value is False:return 'false'
 if isinstance(value,str):
  eq='===='
  while ']'+eq+']' in value:eq+='='
  return '['+eq+'['+value+']'+eq+']'
 if isinstance(value,(int,float)):return str(value)
 if isinstance(value,list):return '{'+','.join(literal(v)for v in value)+'}'
 return '{'+','.join('[ '+literal(k)+' ]='+literal(v)for k,v in value.items())+'}'
plans=json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'))
extra='\nlocal plans='+literal(plans)+'\nscript_path=function()return '+literal(str(pathlib.Path(__file__).resolve().parents[1]/'obs').replace('\\','/')+'/')+' end\n'+r'''
obs.obs_data_get_double=obs.obs_data_get_int
obs.obs_data_get_obj=function(d,k)return d[k] and data(d[k])end
obs.obs_data_get_array=function(d,k)return d[k]end
obs.obs_data_array_count=function(a)return #a end
obs.obs_data_array_item=function(a,i)return data(a[i+1])end
obs.obs_data_array_release=function()end
obs.obs_data_array_create=function()return {}end
obs.obs_data_array_push_back=function(a,d)local copy={};for k,v in pairs(d)do copy[k]=v end;a[#a+1]=copy end
obs.obs_data_set_array=function(d,k,a)d[k]=a end
local root,pool={id="root",kind="scene",items={}},{ };pool.root=root;source.id=sourceUuid;source.kind="browser_source";pool[sourceUuid]=source
local originalItem={id=-1,parent=root,source=source,visible=true,pos={x=7,y=8}};root.items[1]=originalItem
obs.obs_get_source_by_uuid=function(id)local s=pool[id];if s then refs=refs+1 end;return s end
obs.obs_get_source_by_name=function(name)if name=="test" then refs=refs+1;return source end;for _,s in pairs(pool)do if s.name==name then refs=refs+1;return s end end end
obs.obs_source_get_uuid=function(s)return s.id end
obs.obs_source_get_name=function(s)return s.name or "test" end
obs.obs_source_get_unversioned_id=function(s)return s.kind end
obs.obs_frontend_get_current_scene=function()refs=refs+1;return root end
obs.obs_scene_from_source=function(s)return s.items and s end
obs.obs_source_get_ref=function(s)refs=refs+1;return s end
obs.obs_scene_enum_items=function(s)local list={};for _,i in ipairs(s.items)do list[#list+1]=i end;return list end
obs.sceneitem_list_release=function()end
obs.obs_sceneitem_get_source=function(i)return i.source end
obs.obs_sceneitem_visible=function(i)return i.visible end
obs.obs_sceneitem_set_visible=function(i,v)assert(not i.removed,'stale scene item visibility');i.visible=v end
obs.vec2=function()return {}end
obs.obs_transform_info=function()return {}end
obs.obs_sceneitem_set_pos=function(i,p)assert(not i.removed,'stale scene item position');i.pos=p end
obs.obs_sceneitem_set_alignment=function()end
obs.obs_sceneitem_get_info=function(i,info)info.pos={x=i.pos and i.pos.x or 0,y=i.pos and i.pos.y or 0};info.scale=i.scale or {x=1,y=1};info.bounds={x=0,y=0};info.rot=i.rot or 0;info.alignment=i.alignment or 5 end
obs.obs_sceneitem_set_info=function(i,info)i.pos=info.pos;i.scale=info.scale;i.rot=info.rot;i.alignment=info.alignment end
obs.obs_sceneitem_crop=function()return {}end
obs.obs_sceneitem_set_crop=function(i,c)assert(not i.removed,'stale scene item crop');i.crop=c end
local nextid,nextitem=0,0
obs.obs_sceneitem_get_id=function(i)return i.id end
obs.obs_scene_add=function(scene,s)nextitem=nextitem+1;local i={id=nextitem,source=s,parent=scene,visible=true};scene.items[#scene.items+1]=i;return i end
obs.obs_scene_add_group=function(scene,name)nextid=nextid+1;local g={id="group"..nextid,name=name,kind="group",items={}};pool[g.id]=g;return obs.obs_scene_add(scene,g)end
obs.obs_sceneitem_group_get_scene=function(i)return i.source.items and i.source end
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
local sceneRefreshes=0
obs.obs_scene_add_group2=function(scene,name,signal)local item=obs.obs_scene_add_group(scene,name);if signal then sceneRefreshes=sceneRefreshes+1 end;return item end
obs.obs_scene_get_source=function(scene)return scene end
obs.obs_source_get_signal_handler=function(s)return s end
obs.calldata_create=function()return {}end
obs.calldata_set_ptr=function(d,k,v)d[k]=v end
obs.signal_handler_signal=function(s,name,d)assert(name=='refresh' and d.scene==s);sceneRefreshes=sceneRefreshes+1 end
obs.calldata_destroy=function()end

obs.obs_sceneitem_defer_group_resize_begin=function(i)i.deferred=(i.deferred or 0)+1 end
obs.obs_sceneitem_defer_group_resize_end=function(i)i.deferred=i.deferred-1;assert(i.deferred>=0)end
obs.obs_sceneitem_group_add_item=function(group,item)
 assert(group.source~=item.source,'group cannot contain itself')
 for n,i in ipairs(item.parent.items)do if i==item then table.remove(item.parent.items,n);break end end
 item.parent=group.source;group.source.items[#group.source.items+1]=item
end
obs.obs_sceneitem_remove=function(i)for n,v in ipairs(i.parent.items)do if v==i then table.remove(i.parent.items,n);i.removed=true;return end end end
obs.obs_source_create=function(kind,name,d)nextid=nextid+1;local s={id="graphics"..nextid,name=name,kind=kind};for k,v in pairs(d)do s[k]=v end;pool[s.id]=s;refs=refs+1;return s end
local nativeUpdate=obs.obs_source_update
local browserWrites=0
obs.obs_source_update=function(s,d)if s.kind=="browser_source"then browserWrites=browserWrites+1 end;nativeUpdate(s,d)end
'''
checks=r'''
style=plans[1];control.revision=style.revision
local settings={enabled=true,source="test",control="fixture/streamkit-status.json",resize=true}
script_load(settings);obs.tick();assert(originalItem.visible==false,"atlas must not appear as a full sheet: "..table.concat(records," / "))
local baseline=browserWrites;local groups=0;for _,s in pairs(pool)do if s.kind=="group"then groups=groups+1;assert(#s.items==13,"expected background + 11 atlas items + foreground")end end;assert(groups==1)
for _,s in pairs(pool)do if s.kind=="group"then for i=3,12 do assert(s.items[i].crop.left>s.items[i-1].crop.left,"member drawing order must follow registration order")end end end
for n=2,#plans do style=plans[n];control.revision=style.revision;obs.tick();assert(browserWrites==baseline,"game state reconfigured a browser source");assert(refs==0 and datarefs==0,"reference leaked")end
assert(source.url==original.url and source.css==original.css,"existing browser source used by other scenes must remain unchanged")
script_save(settings);assert(settings.stable_atlas_uuid~="");assert(settings.stable_group_uuid~="");assert(settings.stable_layer_uuid~="")
control.active=false;obs.tick();assert(originalItem.visible==true,"explicit stop must restore original scene visibility")
script_unload();assert(refs==0 and datarefs==0 and settingsrefs==0)
print("Stable OBS Lua: death, exile, colours, leave, lobby empty and return; zero browser reconfiguration; owned group and visibility recovery; references passed")
'''
if __name__=='__main__':host.run_lua(checks,extra)
