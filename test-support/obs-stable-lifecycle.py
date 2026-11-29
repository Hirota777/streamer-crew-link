"""Lifecycle regressions in OBS LuaJIT; no live OBS scenes are accessed."""
import importlib.util,pathlib,sys
spec=importlib.util.spec_from_file_location('stable',pathlib.Path(__file__).with_name('obs-stable.py'));host=importlib.util.module_from_spec(spec);spec.loader.exec_module(host)
setup=r'''
style=plans[1];control.revision=style.revision
source.crew_link_owner="streamer-crew-link-streamkit"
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
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end end end
assert(create_crew_display(nil,nil)==true)
local other=group_item(second);assert(other and other.visible and first.visible,"explicit create must add the selected scene's display")
assert(#first.source.items==13 and #other.source.items==13)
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
'first_create':r'''
script_unload();dofile(script_path()..'streamer-crew-link.lua')
settings={enabled=false,source='',source_uuid='',auto_source_uuid='',control='fixture/streamkit-status.json',resize=true}
obs.obs_scene_find_source_recursive=function(scene,name)for _,i in ipairs(scene.items)do if obs.obs_source_get_name(i.source)==name then return i end end end
script_load(settings);assert(create_crew_display(nil,nil)==true);script_save(settings)
local created=pool[settings.stable_group_uuid];assert(created and #created.items==13,'first explicit create must build its group')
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
if __name__=='__main__':
 name=sys.argv[2];host.host.run_lua(setup+checks[name]+r'''
assert(source.url==original.url and source.css==original.css,"existing browser source was changed")
script_unload();assert(refs==0 and datarefs==0 and settingsrefs==0,"references leaked on unload")
print("Lifecycle references passed")
''',host.extra)
