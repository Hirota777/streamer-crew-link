-- Stable Streamkit atlas. Browser settings change only for explicit layout changes.
local M={}
function M.new(obs,settings)
 local owner='streamer-crew-link-stable-v1'
 local state={master=obs.obs_data_get_string(settings,'stable_master_uuid'),atlas_uuid=obs.obs_data_get_string(settings,'stable_atlas_uuid'),layer_uuid=obs.obs_data_get_string(settings,'stable_layer_uuid'),records={},layout=''}
 local function uuid(s)return obs.obs_source_get_uuid(s)end
 local function source(id)if id and id~='' then return obs.obs_get_source_by_uuid(id)end end
 local function owned(s,master)
  local d=obs.obs_source_get_settings(s)
  local ok=obs.obs_data_get_string(d,'crew_link_owner')==owner and obs.obs_data_get_string(d,'crew_link_master')==master
  obs.obs_data_release(d);return ok
 end
 local function array(d,key,fn)
  local a=obs.obs_data_get_array(d,key);if not a then return end
  local ok,err=pcall(function()for i=0,obs.obs_data_array_count(a)-1 do local v=obs.obs_data_array_item(a,i);local good,message=pcall(fn,v,i);obs.obs_data_release(v);if not good then error(message)end end end)
  obs.obs_data_array_release(a);if not ok then error(err)end
 end
 local function number(d,k)local n=obs.obs_data_get_double(d,k);if n~=n or n<0 or n>16384 then error('表示位置が不正です。')end;return n end
 local function place(item,x,y)local p=obs.vec2();p.x=x;p.y=y;obs.obs_sceneitem_set_pos(item,p);obs.obs_sceneitem_set_alignment(item,5)end
 local function crop(item,left,top,width,height,totalwidth,totalheight)
  local c=obs.obs_sceneitem_crop();c.left=math.floor(left);c.top=math.floor(top);c.right=math.max(0,math.ceil(totalwidth-left-width));c.bottom=math.max(0,math.ceil(totalheight-top-height));obs.obs_sceneitem_set_crop(item,c)
 end
 local function visible(item,value)if item then obs.obs_sceneitem_set_visible(item,value)end end
 -- Keep strong enumeration references until all mutations in this scope finish.
 local function with_items(scene,fn)
  local list=obs.obs_scene_enum_items(scene)or{};local ok,result=pcall(fn,list);obs.sceneitem_list_release(list);if not ok then error(result)end;return result
 end
 local function find(list,id)for _,item in ipairs(list)do if uuid(obs.obs_sceneitem_get_source(item))==id then return item end end end
 -- Recurse only through groups belonging to this scene, never into referenced
 -- scenes. The caller holds all enumeration references until mutations finish.
 local function locate(scene,id,enumerate)
  local list=enumerate(scene);local item=find(list,id);if item then return item,scene end
  for _,child in ipairs(list)do
   local group=obs.obs_sceneitem_group_get_scene(child)
   if group then local found,parent=locate(group,id,enumerate);if found then return found,parent end end
  end
 end
 local function map_items(list)local map={};for _,item in ipairs(list)do map[obs.obs_sceneitem_get_id(item)]=item end;return map end
 local function valid_graph(record,map)
  if not record.back or not record.front or not map[record.back]or not map[record.front]then return false end
  if uuid(obs.obs_sceneitem_get_source(map[record.back]))~=state.layer_uuid or uuid(obs.obs_sceneitem_get_source(map[record.front]))~=state.layer_uuid then return false end
  for _,id in pairs(record.items)do if not map[id]or uuid(obs.obs_sceneitem_get_source(map[id]))~=state.atlas_uuid then return false end end
  return true
 end
 local function invalidate(record)record.layout='';record.items={};record.back=nil;record.front=nil end
 local function unique(prefix)
  for i=1,100 do local name=prefix..(i==1 and ''or' '..i);local s=obs.obs_get_source_by_name(name);if s then obs.obs_source_release(s)else return name end end;error('表示名を確保できません。')
 end
 local function tag(s)local d=obs.obs_data_create();obs.obs_data_set_string(d,'crew_link_owner',owner);obs.obs_data_set_string(d,'crew_link_master',state.master);obs.obs_source_update(s,d);obs.obs_data_release(d)end
 local function record_from(d)
  local id=obs.obs_data_get_string(d,'scene_uuid');if id==''then return end
  state.records[id]={scene_uuid=id,group_uuid=obs.obs_data_get_string(d,'group_uuid'),original_visible=obs.obs_data_get_bool(d,'original_visible'),last_visible=obs.obs_data_get_bool(d,'visible'),stopped=true,items={},layout=''}
 end
 array(settings,'stable_scenes',record_from)
 if not next(state.records)then
  local id=obs.obs_data_get_string(settings,'stable_scene_uuid')
  if id~=''then local saved_visible=nil;if obs.obs_data_get_bool(settings,'stable_visibility_valid')then saved_visible=obs.obs_data_get_bool(settings,'stable_group_visible')end;state.records[id]={scene_uuid=id,group_uuid=obs.obs_data_get_string(settings,'stable_group_uuid'),original_visible=obs.obs_data_get_bool(settings,'stable_original_visible'),last_visible=saved_visible,stopped=true,items={},layout=''}end
 end
 local function inspect(record,fn)
  local root=source(record.scene_uuid);if not root then return false end
  local scene=obs.obs_scene_from_source(root);local group=source(record.group_uuid)
  local lists={};local function enumerate(s)local list=obs.obs_scene_enum_items(s)or{};lists[#lists+1]=list;return list end
  local ok,result=pcall(function()if scene then local item,parent=locate(scene,record.group_uuid,enumerate);local original=locate(scene,state.master,enumerate);return fn(parent or scene,group,item,original)end;return false end)
  for i=#lists,1,-1 do obs.sceneitem_list_release(lists[i])end
  if group then obs.obs_source_release(group)end;obs.obs_source_release(root);if not ok then error(result)end;return result
 end
 function state.stop()
  for _,record in pairs(state.records)do
   inspect(record,function(_,group,item,original)
    if group and item and owned(group,state.master)then if not record.stopped then record.last_visible=obs.obs_sceneitem_visible(item)end;visible(item,false)end
    visible(original,record.original_visible);return true
   end)
   record.stopped=true
  end
 end
 function state.needsRepair()
  local atlas,layer=source(state.atlas_uuid),source(state.layer_uuid);local valid=atlas and layer and owned(atlas,state.master)and owned(layer,state.master)
  if atlas then obs.obs_source_release(atlas)end;if layer then obs.obs_source_release(layer)end;if not valid then return true end
  if not next(state.records)then return true end
  for _,record in pairs(state.records)do
   local good=inspect(record,function(_,group,item)
    if not group or not item or not owned(group,state.master)then return false end
    if not record.stopped then record.last_visible=obs.obs_sceneitem_visible(item)end
    local scene=obs.obs_sceneitem_group_get_scene(item);if not scene then return false end
    return with_items(scene,function(list)return record.layout==state.layout and valid_graph(record,map_items(list))end)
   end)
   if not good then return true end
  end
  return false
 end
 function state.save(d)
  obs.obs_data_set_string(d,'stable_master_uuid',state.master);obs.obs_data_set_string(d,'stable_atlas_uuid',state.atlas_uuid);obs.obs_data_set_string(d,'stable_layer_uuid',state.layer_uuid)
  local a=obs.obs_data_array_create()
  for _,record in pairs(state.records)do
   inspect(record,function(_,group,item)if group and item and owned(group,state.master)and not record.stopped then record.last_visible=obs.obs_sceneitem_visible(item)end;return true end)
   local row=obs.obs_data_create();obs.obs_data_set_string(row,'scene_uuid',record.scene_uuid);obs.obs_data_set_string(row,'group_uuid',record.group_uuid);obs.obs_data_set_bool(row,'original_visible',record.original_visible);obs.obs_data_set_bool(row,'visible',record.last_visible~=false);obs.obs_data_array_push_back(a,row);obs.obs_data_release(row)
   -- Retain the original single-scene fields for older trial settings.
   obs.obs_data_set_string(d,'stable_scene_uuid',record.scene_uuid);obs.obs_data_set_string(d,'stable_group_uuid',record.group_uuid);obs.obs_data_set_bool(d,'stable_original_visible',record.original_visible);obs.obs_data_set_bool(d,'stable_group_visible',record.last_visible~=false);obs.obs_data_set_bool(d,'stable_visibility_valid',true)
  end
  obs.obs_data_set_array(d,'stable_scenes',a);obs.obs_data_array_release(a)
 end
 function state.apply(master,style,base_css,requested_scene)
  local refs,data,lists={},{},{}
  local function keep(s)if s then refs[#refs+1]=s end;return s end
  local function object(parent,key)local d=obs.obs_data_get_obj(parent,key);if not d then error('表示情報がありません。')end;data[#data+1]=d;return d end
  local function enumerate(scene)local list=obs.obs_scene_enum_items(scene)or{};lists[#lists+1]=list;return list end
  local function body()
   local masterid=uuid(master)
   if state.master~=''and state.master~=masterid then state.stop();state.records={};state.atlas_uuid='';state.layer_uuid='';state.layout=''end;state.master=masterid
   local layout=obs.obs_data_get_string(style,'layoutRevision');if #layout~=24 or not layout:match('^[a-f0-9]+$')then error('表示情報の識別子が不正です。')end
   local atlas,layer=object(style,'atlas'),object(style,'layer');local aw,ah=number(atlas,'width'),number(atlas,'height')
   local lw,lh,pw,ph=number(layer,'width'),number(layer,'height'),number(layer,'planeWidth'),number(layer,'planeHeight');local axis=obs.obs_data_get_string(layer,'axis');local url=obs.obs_data_get_string(layer,'url')
   if url~='http://127.0.0.1:37891/streamkit-layer?layout='..layout or aw<40 or ah<40 or aw>8192 or ah>8192 or lw<40 or lh<40 or lw>8192 or lh>8192 or pw~=aw or ph~=ah or not((axis=='x'and lw==pw*2 and lh==ph)or(axis=='y'and lh==ph*2 and lw==pw))then error('重ね合わせ表示の保存先が不正です。')end
   local tiles,tile_order,placements={},{},{}
   array(atlas,'tiles',function(t)local k=obs.obs_data_get_string(t,'key');if #k==0 or #k>160 or tiles[k]then error('表示対象が不正です。')end;tiles[k]={x=number(t,'x'),y=number(t,'y'),width=number(t,'width'),height=number(t,'height')};tile_order[#tile_order+1]=k end)
   array(style,'placements',function(p)local k=obs.obs_data_get_string(p,'key');if not tiles[k]or placements[k]then error('表示対象が不正です。')end;placements[k]={x=number(p,'x'),y=number(p,'y')}end)
   local width,height=number(style,'width'),number(style,'height');if width<40 or height<40 or width>pw or height>ph then error('表示サイズが不正です。')end
   local function add_scene(root,explicit)
    if not root then return false end;local scene=obs.obs_scene_from_source(root);if not scene then error('通常のシーンを選んでください。')end
    local id=uuid(root);local original=locate(scene,masterid,enumerate);if not original then error('対象のブラウザーソースがあるシーンを選んでください。')end
    if not state.records[id]then state.records[id]={scene_uuid=id,group_uuid='',original_visible=obs.obs_sceneitem_visible(original),items={},layout=''}end
    if explicit then state.records[id].show_requested=true end;return true
   end
   if requested_scene and requested_scene~=''then if not add_scene(keep(source(requested_scene)),true)then error('表示先のシーンが見つかりません。')end
   elseif not next(state.records)then
    local root
    if type(obs.obs_frontend_preview_program_mode_active)=='function'and obs.obs_frontend_preview_program_mode_active()then root=keep(obs.obs_frontend_get_current_preview_scene())else root=keep(obs.obs_frontend_get_current_scene())end
    if not add_scene(root,false)then return false end
   end
   local changed_sources=false
   local function browser(id,title,values)
    local s=keep(source(id));if s and not owned(s,masterid)then error('表示ソースの所有情報を確認できません。')end
    local d=obs.obs_data_create();for k,v in pairs(values)do if type(v)=='number'then obs.obs_data_set_int(d,k,v)else obs.obs_data_set_string(d,k,v)end end
    if not s then obs.obs_data_set_string(d,'crew_link_owner',owner);obs.obs_data_set_string(d,'crew_link_master',masterid);s=keep(obs.obs_source_create('browser_source',unique(title),d,nil));changed_sources=true
    else local current=obs.obs_source_get_settings(s);local changed=false;for k,v in pairs(values)do if(type(v)=='number'and obs.obs_data_get_int(current,k)or obs.obs_data_get_string(current,k))~=v then changed=true end end;obs.obs_data_release(current);if changed then obs.obs_source_update(s,d)end end
    obs.obs_data_release(d);if not s then error('表示ソースを作成できません。')end;return s
   end
   local old_atlas,old_layer=state.atlas_uuid,state.layer_uuid
   local graphics=browser(state.layer_uuid,'Streamer crew link クルー',{url=url,width=lw,height=lh});state.layer_uuid=uuid(graphics)
   local official=browser(state.atlas_uuid,'Streamer crew link Discord',{url=obs.obs_data_get_string(style,'url'),css=(base_css or'')..'\n'..obs.obs_data_get_string(style,'css'),width=aw,height=ah});state.atlas_uuid=uuid(official)
   for id,record in pairs(state.records)do
    local root=keep(source(id));local scene=root and obs.obs_scene_from_source(root)or nil
    if not scene then state.records[id]=nil
    else
     local original,original_parent=locate(scene,masterid,enumerate);local group=keep(source(record.group_uuid));if group and not owned(group,masterid)then error('表示グループの所有情報を確認できません。')end
     local groupitem=group and locate(scene,record.group_uuid,enumerate)or nil;local created=false
     if not groupitem then
      if not original then error('対象のブラウザーソースがあるシーンを確認してください。')end
      -- Create beside the anchor in the same coordinate system. Parent group
      -- transforms then apply equally to both, without moving user content.
      groupitem=obs.obs_scene_add_group(original_parent,unique('Streamer crew link 表示'));if not groupitem then error('表示グループを作成できません。')end
      group=keep(obs.obs_source_get_ref(obs.obs_sceneitem_get_source(groupitem)));tag(group);record.group_uuid=uuid(group);invalidate(record);created=true
      local info=obs.obs_transform_info();(obs.obs_sceneitem_get_info2 or obs.obs_sceneitem_get_info)(original,info);(obs.obs_sceneitem_set_info2 or obs.obs_sceneitem_set_info)(groupitem,info)
     elseif not record.stopped then record.last_visible=obs.obs_sceneitem_visible(groupitem)end
     local group_scene=obs.obs_sceneitem_group_get_scene(groupitem);if not group_scene then error('表示グループを確認してください。')end
     local children=enumerate(group_scene);local map=map_items(children)
     local complete=record.layout==layout and not changed_sources and valid_graph(record,map)
     if complete then local count=0;for _ in pairs(record.items)do count=count+1 end;local expected=0;for _ in pairs(tiles)do expected=expected+1 end;complete=count==expected end
     if not complete then
      invalidate(record)
      for _,item in ipairs(children)do local s=obs.obs_sceneitem_get_source(item);local sid=uuid(s);if(sid==state.atlas_uuid or sid==state.layer_uuid or sid==old_atlas or sid==old_layer)and owned(s,masterid)then obs.obs_sceneitem_remove(item)end end
      local back=obs.obs_scene_add(group_scene,graphics);place(back,0,0);record.back=obs.obs_sceneitem_get_id(back)
      for _,k in ipairs(tile_order)do local t=tiles[k];local item=obs.obs_scene_add(group_scene,official);crop(item,t.x,t.y,t.width,t.height,aw,ah);visible(item,false);record.items[k]=obs.obs_sceneitem_get_id(item)end
      local front=obs.obs_scene_add(group_scene,graphics);place(front,0,0);record.front=obs.obs_sceneitem_get_id(front);record.layout=layout
      map=map_items(enumerate(group_scene))
     end
     crop(map[record.back],0,0,width,height,lw,lh);crop(map[record.front],axis=='x'and pw or 0,axis=='y'and ph or 0,width,height,lw,lh)
     for k,itemid in pairs(record.items)do local item=map[itemid];local p=placements[k];if p then place(item,p.x,p.y)end;visible(item,p~=nil)end
     visible(original,false)
     if record.show_requested then visible(groupitem,true)
     elseif created or record.stopped then visible(groupitem,record.last_visible~=false)end
     record.last_visible=obs.obs_sceneitem_visible(groupitem);record.stopped=false;record.show_requested=false
    end
   end
   state.layout=layout;return true
  end
  local ok,result=pcall(body)
  for i=#lists,1,-1 do obs.sceneitem_list_release(lists[i])end
  for i=#data,1,-1 do obs.obs_data_release(data[i])end
  for i=#refs,1,-1 do obs.obs_source_release(refs[i])end
  if not ok then error(result)end;return result
 end
 return state
end
return M
