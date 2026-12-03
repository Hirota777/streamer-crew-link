"""Lifecycle regressions in OBS LuaJIT; no live OBS scenes are accessed."""
import importlib.util,pathlib,sys
spec=importlib.util.spec_from_file_location('stable',pathlib.Path(__file__).with_name('obs-stable.py'));host=importlib.util.module_from_spec(spec);spec.loader.exec_module(host)
setup=r'''
style=plans[1];control.revision=style.revision
source.crew_link_owner="streamer-crew-link-streamkit";source.url="about:blank";original.url="about:blank"
local settings={enabled=true,source="test",source_uuid=sourceUuid,auto_source_uuid=sourceUuid,control="fixture/streamkit-status.json",resize=true}
script_load(settings);obs.tick();script_save(settings)
local baseline=browserWrites
local function group_item(scene)for _,i in ipairs(scene.items)do if i.source.kind=="group"then return i end end end
local function clean()assert(refs==0 and datarefs==0,"references leaked")end
'''
checks={
'group':r'''
local old=pool[settings.stable_group_uuid];local olditems=obs.obs_scene_enum_items(old)
for _,i in ipairs(olditems)do obs.obs_sceneitem_remove(i)end
obs.obs_sceneitem_remove(group_item(root));pool[old.id]=nil
obs.tick();script_save(settings)
local replacement=pool[settings.stable_group_uuid]
assert(replacement and replacement~=old and #replacement.items==13,"replacement group must be fully rebuilt even without a new game revision")
assert(group_item(root).visible==true);assert(browserWrites==baseline,"repair must reuse the existing browser sources")
for _,i in ipairs(olditems)do assert(i.removed)end
clean()
''',
'children':r'''
local group=pool[settings.stable_group_uuid];local user={id="user-owned",kind="image_source"};pool[user.id]=user
local useritem=obs.obs_scene_add(group,user)
local removed
for _,i in ipairs(group.items)do if i.source.id==settings.stable_atlas_uuid then removed=i;break end end
obs.obs_sceneitem_remove(removed);obs.tick()
assert(#group.items==14,"missing member tile must be rebuilt")
assert(not useritem.removed,"unrelated user item must be preserved")
assert(browserWrites==baseline);clean()
''',
'graphics':r'''
local group=pool[settings.stable_group_uuid];local removed_id=settings.stable_layer_uuid
obs.obs_sceneitem_set_visible(group_item(root),false)
for _,i in ipairs(obs.obs_scene_enum_items(group))do if i.source.id==removed_id then obs.obs_sceneitem_remove(i)end end
pool[removed_id]=nil;obs.tick();script_save(settings)
assert(settings.stable_layer_uuid~=removed_id and #group.items==13,"missing graphics source must be recreated and reattached")
assert(not group_item(root).visible,"repair must preserve manual hide")
assert(browserWrites==baseline);clean()
''',
'visibility':r'''
obs.obs_sceneitem_set_visible(group_item(root),false)
style=plans[2];control.revision=style.revision;obs.tick()
assert(not group_item(root).visible,"game updates must not override manual hide")
control.active=false;obs.tick();control.active=true;obs.tick()
assert(not group_item(root).visible,"pause and resume must retain manual hide")
script_save(settings);script_unload();dofile(script_path()..'streamer-crew-link.lua');script_load(settings);obs.tick()
assert(not group_item(root).visible,"manual hide must persist across script reload")
assert(browserWrites==baseline);clean()
''',
'scenes':r'''
local first=group_item(root);local second={id="scene-two",kind="scene",items={}};pool[second.id]=second
obs.obs_frontend_get_current_scene=function()refs=refs+1;return second end
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
assert(create_crew_display(nil,nil)==true)
local other=group_item(second);assert(other and other.visible and first.visible,"explicit create must add the selected scene's display")
assert(#first.source.items==13 and #other.source.items==14)
obs.obs_sceneitem_set_visible(first,false)
style=plans[2];control.revision=style.revision;obs.tick()
assert(not first.visible and other.visible,"visibility must be independent per scene")
obs.obs_sceneitem_set_visible(other,false);assert(create_crew_display(nil,nil)==true)
assert(other.visible and not first.visible,"explicit create may show only its chosen scene")
local count=0;for _,i in ipairs(second.items)do if i.source.kind=="group"then count=count+1 end end;assert(count==1,"repeat create must reuse the scene's group")
script_save(settings);assert(#settings.stable_scenes==2);assert(browserWrites==baseline);clean()
script_unload();dofile(script_path()..'streamer-crew-link.lua');script_load(settings);obs.tick()
assert(not first.visible and other.visible,"all scene records must survive reload")
assert(browserWrites==baseline);clean()
''',
'stale_first_create':r'''
script_unload();dofile(script_path()..'streamer-crew-link.lua')
settings={enabled=true,source='',source_uuid='deleted-auto',auto_source_uuid='deleted-auto',control='fixture/streamkit-status.json',resize=true,recovery_valid=true,recovery_uuid='deleted-auto',recovery_source='old auto',recovery_original_url='about:blank',recovery_applied_url='about:blank',recovery_original_css='',recovery_applied_css=''}
local open=io.open;io.open=function(filename,mode)if filename==''then return nil end;return open(filename,mode)end
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
script_load(settings);assert(create_crew_display(nil,nil)==true,'explicit create must recover from missing old auto source after startup');script_save(settings)
local created=pool[settings.stable_group_uuid];assert(created and #created.items==14,'recovery must create a complete display group')
assert(settings.auto_source_uuid~='deleted-auto');assert(source.url==original.url,'unrelated browser preserved');clean()
''',
'group_refresh':r'''
assert(sceneRefreshes>0,'initial group creation must notify the OBS source list')
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
local before=sceneRefreshes
style=plans[2];control.revision=style.revision;obs.tick()
assert(sceneRefreshes==before,'ordinary death update must not refresh the source tree')
assert(create_crew_display(nil,nil)==true);assert(sceneRefreshes==before+1,'explicit reuse must refresh an existing invisible-in-UI group')
clean()
''',
'first_create':r'''
script_unload();dofile(script_path()..'streamer-crew-link.lua')
settings={enabled=false,source='',source_uuid='',auto_source_uuid='',control='fixture/streamkit-status.json',resize=true}
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
script_load(settings);assert(create_crew_display(nil,nil)==true);script_save(settings)
local created=pool[settings.stable_group_uuid];assert(created and #created.items==14,'first explicit create must build its group')
assert(pool[settings.auto_source_uuid].url=='about:blank','original anchor source must not be repurposed')
assert(browserWrites==baseline);clean()
''',
'legacy_visibility':r'''
obs.obs_sceneitem_set_visible(group_item(root),false);script_save(settings)
settings.stable_scenes=nil;settings.stable_visibility_valid=true;settings.stable_group_visible=false
script_unload();dofile(script_path()..'streamer-crew-link.lua');script_load(settings);obs.tick()
assert(not group_item(root).visible,'legacy single-scene visibility must preserve false')
assert(browserWrites==baseline);clean()
''',
'nested':r'''
script_unload()
for _,i in ipairs(obs.obs_scene_enum_items(root))do if i.source.kind=='group'then obs.obs_sceneitem_remove(i)end end
root.items={}
local outeritem=obs.obs_scene_add_group(root,'user outer');local outer=outeritem.source
local inneritem=obs.obs_scene_add_group(outer,'user inner');local inner=inneritem.source
outeritem.pos={x=150,y=200};inneritem.pos={x=25,y=30}
originalItem.parent=inner;originalItem.pos={x=31,y=47};originalItem.visible=true;inner.items={originalItem}
dofile(script_path()..'streamer-crew-link.lua')
settings={enabled=true,source='test',source_uuid=sourceUuid,auto_source_uuid=sourceUuid,control='fixture/streamkit-status.json',resize=true}
script_load(settings);obs.tick();script_save(settings)
local display=group_item(inner);assert(display and #display.source.items==13,'nested anchor must create a complete sibling display')
assert(#root.items==1 and #outer.items==1 and #inner.items==2,'user hierarchy must be preserved')
assert(display.pos.x==31 and display.pos.y==47,'local anchor transform must be copied within the same parent')
assert(outeritem.pos.x==150 and inneritem.pos.x==25,'parent transforms must not change')
assert(not originalItem.visible and display.visible)
local nestedWrites=browserWrites
obs.obs_sceneitem_set_visible(display,false)
style=plans[2];control.revision=style.revision;obs.tick()
assert(not display.visible and browserWrites==nestedWrites,'nested game update must preserve hide and browser settings')
script_save(settings);script_unload();assert(originalItem.visible,'nested anchor visibility must restore on unload')
dofile(script_path()..'streamer-crew-link.lua');script_load(settings);obs.tick()
assert(not display.visible and not originalItem.visible,'nested hide must persist on reload')
local old=display.source
for _,i in ipairs(obs.obs_scene_enum_items(old))do obs.obs_sceneitem_remove(i)end
obs.obs_sceneitem_remove(display);pool[old.id]=nil
obs.tick();script_save(settings);display=group_item(inner)
assert(display and display.source~=old and #display.source.items==13,'nested deletion must repair in the original parent')
assert(display.pos.x==31 and display.pos.y==47 and not display.visible)
assert(browserWrites==nestedWrites);clean()
assert(create_crew_display(nil,nil)==true);script_save(settings)
assert(#root.items==1 and #outer.items==1 and #inner.items==1,'packing must preserve user ancestors and remove only the sibling control item')
assert(originalItem.parent==display.source and #display.source.items==14 and not originalItem.visible)
assert(display.pos.x==31 and display.pos.y==47 and outeritem.pos.x==150 and inneritem.pos.x==25,'nested grouping must preserve every outer transform')
clean()
''',
'crew_color':r'''
local group=group_item(root);local first=group.source.items[1]
style=plans[2];control.revision=style.revision;obs.tick()
assert(browserWrites==baseline+1,'only the official browser CSS may change on an actual colour change')
assert(group_item(root)==group and group.source.items[1]==first,'colour changes must not rebuild group items')
assert(plans[1].layoutRevision==style.layoutRevision,'colour changes must preserve graphics page URL and layout')
style=plans[3];control.revision=style.revision;obs.tick()
assert(browserWrites==baseline+1,'subsequent exile must not rewrite CSS')
assert(group_item(root)==group and group.source.items[1]==first)
clean()
''',
'ownership':r'''
local group=pool[settings.stable_group_uuid];group.crew_link_owner="another-app"
local items=#group.items;style=plans[2];control.revision=style.revision;obs.tick()
assert(#group.items==items and group.crew_link_owner=="another-app","foreign ownership must not be overwritten")
assert(browserWrites==baseline);clean()
group.crew_link_owner="streamer-crew-link-stable-v1"
'''
}

checks['ungroup_recreate']=r'''
local oldgroup=group_item(root);local oldatlas=settings.stable_atlas_uuid;local oldlayer=settings.stable_layer_uuid
local moved={}
for _,item in ipairs(obs.obs_scene_enum_items(oldgroup.source))do
 local new=obs.obs_scene_add(root,item.source);new.visible=item.visible;moved[#moved+1]={item=new,visible=new.visible};obs.obs_sceneitem_remove(item)
end
local user={id='user-orphan',kind='image_source'};pool[user.id]=user;local useritem=obs.obs_scene_add(root,user)
local other={id='other-scene',kind='scene',items={}};pool[other.id]=other;local otheritem=obs.obs_scene_add(other,pool[oldatlas])
obs.obs_sceneitem_remove(oldgroup);pool[oldgroup.source.id]=nil
for index,item in ipairs(root.items)do if item==originalItem then table.remove(root.items,index);break end end;pool[sourceUuid]=nil
obs.tick();style=plans[2];control.revision=style.revision;obs.tick();assert(browserWrites==baseline)
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
assert(create_crew_display(nil,nil)==true);script_save(settings)
assert(#settings.stable_hidden_items==13,'must save recovery for all old managed standalone items')
for _,entry in ipairs(moved)do assert(not entry.item.removed and not entry.item.visible,'old managed items must be hidden, never deleted')end
assert(useritem.visible and otheritem.visible,'unrelated items and other scenes must remain unchanged')
control.active=false;obs.tick()
for _,entry in ipairs(moved)do assert(entry.item.visible==entry.visible,'stop must restore original orphan visibility')end
obs.tick();obs.tick();script_save(settings);assert(#settings.stable_hidden_items==13,'repeated stop must keep recovery metadata')
control.active=true;obs.tick()
for _,entry in ipairs(moved)do assert(not entry.item.visible,'resume must hide old managed items again')end
script_save(settings);script_unload();dofile(script_path()..'streamer-crew-link.lua');script_load(settings);obs.tick()
for _,entry in ipairs(moved)do assert(not entry.item.visible,'orphan suppression must persist through script reload')end
assert(useritem.visible and otheritem.visible);clean()
'''
checks['ack_sync']=r'''
local normal_open=io.open;local last_ack=nil;local pending_ack=nil;local fail_open=false;local fail_close=false;local fail_publish=false
os.remove=function()return true end
os.rename=function()if fail_publish then return nil,'locked' end;last_ack=pending_ack;return true end
io.open=function(filename,mode)
 if mode=='wb' then
  if fail_open then return nil end
  return {write=function(self,text)self.text=text;return self end,close=function(self)if fail_close then return nil,'disk full' end;pending_ack=self.text;return true end}
 end
 return normal_open(filename,mode)
end
style.syncSession=string.rep('a',32);style.revision=string.rep('b',24);control.revision=style.revision;obs.tick()
assert(last_ack and last_ack:find(style.revision,1,true),'successful placement must acknowledge its revision')
local group=pool[settings.stable_group_uuid];local lasttile=group.items[12];assert(lasttile.visible)
local before=last_ack
style=plans[2];style.syncSession=string.rep('a',32);style.revision=string.rep('c',24);control.revision=style.revision;table.remove(style.placements)
fail_open=true;obs.tick();assert(lasttile.visible and last_ack==before,'cannot advance placement when confirmation file cannot be opened')
fail_open=false;fail_close=true;obs.tick();assert(lasttile.visible and last_ack==before,'confirmation failure must roll placement back')
fail_close=false;fail_publish=true;obs.tick();assert(lasttile.visible and last_ack==before,'publish failure must roll placement back')
fail_publish=false
local native_visible=obs.obs_sceneitem_set_visible;local fail_once=true
obs.obs_sceneitem_set_visible=function(item,value)native_visible(item,value);if fail_once and item==lasttile and not value then fail_once=false;error('injected partial placement failure')end end
obs.tick();assert(lasttile.visible and last_ack==before,'partial scene mutation must roll back without confirming')
obs.obs_sceneitem_set_visible=native_visible
obs.tick();assert(not lasttile.visible and last_ack~=before,'retry must confirm the latest placement')
local accepted=last_ack
pool[sourceUuid]=nil;style.revision=string.rep('d',24);control.revision=style.revision;obs.tick();assert(last_ack==accepted,'missing anchor must not confirm newer crew data')
pool[sourceUuid]=source;clean()
'''


checks['packed_anchor']=r'''
local oldgroup=group_item(root);oldgroup.pos={x=203,y=117};oldgroup.scale={x=.75,y=.75};oldgroup.rot=15
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end;local g=obs.obs_sceneitem_group_get_scene(i);if g then local found=obs.obs_scene_find_source_recursive(g,name);if found then return found end end end end
assert(create_crew_display(nil,nil)==true);script_save(settings)
assert(#root.items==1 and root.items[1]==oldgroup,'only one top-level group should remain')
assert(#oldgroup.source.items==14 and originalItem.parent==oldgroup.source and not originalItem.visible,'control anchor must be hidden inside the group')
assert(originalItem.crop.right==original.width-1 and originalItem.crop.bottom==original.height-1,'blank control item must be cropped to one pixel')
assert(originalItem.pos.x==0 and originalItem.pos.y==0 and originalItem.scale.x==1,'control item must use local group coordinates')
assert(oldgroup.pos.x==203 and oldgroup.pos.y==117 and oldgroup.scale.x==.75 and oldgroup.rot==15,'packing must preserve outer translation, scale, and rotation')
assert(oldgroup.deferred==0 and settings.stable_scenes[1].packed,'deferred resize must end and packed state must persist')
local count=#oldgroup.source.items
assert(create_crew_display(nil,nil)==true);assert(#root.items==1 and #oldgroup.source.items==count,'repeated create must not add another anchor')
oldgroup.visible=false;style=plans[2];control.revision=style.revision;obs.tick();assert(not oldgroup.visible and #root.items==1,'game update must preserve manual hide and grouping')
assert(browserWrites==baseline,'packing or death must not reload browser sources')
local duplicate=obs.obs_scene_add(root,source);control.active=false;obs.tick();obs.tick();assert(duplicate.visible,'stop must not change a user-added extra reference to the same source');obs.obs_sceneitem_remove(duplicate)
assert(not oldgroup.visible and not originalItem.visible and #root.items==1,'stop must not expose the control item or split the group')
control.active=true;obs.tick();assert(not oldgroup.visible and not originalItem.visible)
script_save(settings);script_unload();dofile(script_path()..'streamer-crew-link.lua');script_load(settings);obs.tick()
assert(#root.items==1 and not oldgroup.visible and not originalItem.visible,'one-group state must survive reload')
assert(create_crew_display(nil,nil)==true);assert(oldgroup.visible and #root.items==1 and #oldgroup.source.items==14,'explicit show must reuse the same packed group')
clean()
'''
checks['manual_anchor']=r'''
source.crew_link_owner='';originalItem.pos={x=70,y=30}
local renderer=dofile(script_path()..'stable-renderer.lua').new(obs,settings)
assert(renderer.apply(source,style,original.css,'root'))
assert(originalItem.parent==root and originalItem.pos.x==70,'user browser source must not be moved or cropped')
assert(not originalItem.crop and not originalItem.visible)
renderer.stop();assert(originalItem.visible,'manual source visibility must still restore')
source.crew_link_owner='streamer-crew-link-streamkit';source.url='https://example.test/custom'
assert(renderer.apply(source,style,original.css,'root'));assert(originalItem.parent==root and not originalItem.crop,'edited nonblank source must not be packed even with the auto marker')
renderer.stop();source.url=original.url;clean()
'''


confirmation_fixture=r'''
local confirmation=nil;local staged=nil;local confirmationWrites=0;local deny_confirmation=false
local normal_open=io.open;local native_json=obs.obs_data_create_from_json
obs.obs_data_create_from_json=function(text)
 if text=='review-confirmation'then
  if not confirmation or not confirmation:find('"schema":1',1,true)then return nil end
  return data({schema=1,session=confirmation:match('"session":"([a-f0-9]+)"'),revision=confirmation:match('"revision":"([a-f0-9]+)"'),layoutRevision=confirmation:match('"layoutRevision":"([a-f0-9]+)"')})
 end
 return native_json(text)
end
io.open=function(filename,mode)
 if filename:find('streamkit-applied.json',1,true)then
  if mode=='wb'then if deny_confirmation then return nil end;return{write=function(self,text)self.text=text;return self end,close=function(self)staged=self.text;return true end}end
  if not confirmation then return nil end;return{read=function()return 'review-confirmation'end,close=function()end}
 end
 return normal_open(filename,mode)
end
os.remove=function()return true end;os.rename=function()confirmation=staged;confirmationWrites=confirmationWrites+1;return true end
style.syncSession=string.rep('a',32);style.revision=string.rep('b',24);control.revision=style.revision;obs.tick();assert(confirmation)
'''
checks['missing_scene_isolation']=confirmation_fixture+r'''
local first=group_item(root);local second={id='review-second',kind='scene',items={}};pool[second.id]=second
obs.obs_frontend_get_current_scene=function()refs=refs+1;return second end
assert(create_crew_display(nil,nil)==true);local other=group_item(second);assert(other and first.visible)
obs.obs_sceneitem_remove(other);pool[other.source.id]=nil;assert(#second.items==0)
obs.tick();assert(first.visible,'removing another display must not hide this valid scene');script_save(settings)
assert(#settings.stable_scenes==1 and settings.stable_scenes[1].scene_uuid=='root','only the deleted display must be unregistered')
local before=browserWrites;style=plans[2];style.syncSession=string.rep('a',32);style.revision=string.rep('c',24);control.revision=style.revision;obs.tick()
assert(first.visible and #second.items==0 and browserWrites==before,'remaining display must keep updating without recreating the removed scene')
assert(confirmation:find(style.revision,1,true));clean()
'''
checks['confirmation_repair']=confirmation_fixture+r'''
local first=group_item(root);first.visible=false;local before_writes=browserWrites;local before_refresh=sceneRefreshes
local count=confirmationWrites
confirmation=nil;for i=1,5 do obs.tick()end
assert(confirmation and confirmationWrites==count+1,'same revision must repair missing confirmation once')
confirmation='broken';obs.tick();assert(confirmation:find(style.revision,1,true),'broken confirmation must self-repair')
confirmation=confirmation:gsub(string.rep('a',32),string.rep('d',32));obs.tick();assert(confirmation:find(string.rep('a',32),1,true),'foreign session must self-repair')
confirmation=nil;deny_confirmation=true;obs.tick();assert(not first.visible and confirmation==nil,'write failure must retain last display and manual hide')
deny_confirmation=false;obs.tick();assert(confirmation,'confirmation retries must recover without a game update')
assert(not first.visible and browserWrites==before_writes and sceneRefreshes==before_refresh,'confirmation-only repair must not update browser, geometry, visibility or source tree')
clean()
'''

if __name__=='__main__':
 name=sys.argv[2];host.host.run_lua(setup+checks[name]+r'''
assert(source.url==original.url and source.css==original.css,"existing browser source was changed")
script_unload();assert(refs==0 and datarefs==0 and settingsrefs==0,"references leaked on unload")
print("Lifecycle references passed")
''',host.extra)
