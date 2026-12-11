class_name AgentRoster
extends RefCounted

## The agents as the runtime last reported them over the protocol: who is in
## the office, on which floor, with which palette and saved seat, and what
## each is doing, read as the current client reads it. existingAgents is the
## whole set, sent each time the transport opens, so it replaces the roster,
## and the activity of an agent it keeps starts over from the replay the
## server sends after it. A message that is not well formed, or that is about
## an agent the roster does not hold, changes nothing.

## What an agent waits on the human for, as the current client's CTO queue
## keeps it: one reason at a time, a permission request outranking waiting
## for input.
enum Wait { NONE, PERMISSION_REQUEST, WAITING_FOR_INPUT }

const LOCAL_MACHINE_ID := "local"
## The largest integer a JSON number carries exactly.
const MAX_SAFE_INTEGER := 9007199254740991.0
## Activity label prefixes → the tool they name, for a tool start without a
## tool name, as the current client maps them.
const LABEL_TOOLS: Dictionary[String, String] = {
	"Reading": "Read",
	"Searching": "Grep",
	"Globbing": "Glob",
	"Fetching": "WebFetch",
	"Searching web": "WebSearch",
	"Writing": "Write",
	"Editing": "Edit",
	"Running": "Bash",
	"Task": "Task",
}
## What ends the first word of an activity label: whitespace or a colon.
const LABEL_WORD_ENDS := " \t\n\r\f\v:"

## Agent id → Agent, in the order they joined.
var agents: Dictionary[int, Agent] = {}
## How many existingAgents snapshots were applied.
var snapshots := 0
## Tool names every agent module reads with: those play the reading animation.
var reading_tools: Dictionary[String, bool] = {}
## Workspace folder name → the areas its agents prefer seats in.
var area_mappings: Dictionary[String, PackedStringArray] = {}


class Agent:
	var id: int
	## The floor it works on.
	var machine_id := LOCAL_MACHINE_ID
	## The server's palette for it, or -1 when the server sent none.
	var palette := -1
	var hue_shift := 0
	## The seat saved for it, or "".
	var seat_id := ""
	var folder_name := ""
	var is_active := true
	## The tool it last started, or "" once its tools cleared.
	var tool_name := ""
	var wait := Wait.NONE

	func _init(agent_id: int) -> void:
		id = agent_id

	## Back to how the current client creates a character: active, no tool, waiting on nothing.
	func reset_activity() -> void:
		is_active = true
		tool_name = ""
		wait = Wait.NONE


## Applies one protocol message. True when an agent joined, left or changed.
func apply(message: Dictionary) -> bool:
	match message.type:
		"providerCapabilities":
			return _read_capabilities(message)
		"areaMappingsLoaded":
			_read_area_mappings(message)
			return false
		"existingAgents":
			return _replace(message)
		"agentCreated":
			return _add(message)
		"agentClosed":
			return _remove(message)
		"agentStatus":
			return _set_status(message)
		"agentToolStart":
			return _start_tool(message)
		"agentToolsClear":
			return _clear_tools(message)
		"agentToolPermission":
			return _request_permission(message)
		"agentToolPermissionClear":
			return _clear_permission(message)
	return false


func _read_capabilities(message: Dictionary) -> bool:
	var providers: Variant = message.get("providers")
	if not providers is Array:
		return false
	var tools: Dictionary[String, bool] = {}
	for provider: Variant in providers:
		if not (provider is Dictionary and _is_string_array(provider.get("readingTools"))):
			return false
		for tool: String in provider.readingTools:
			tools[tool] = true
	reading_tools = tools
	return true


func _read_area_mappings(message: Dictionary) -> void:
	var mappings: Variant = message.get("mappings")
	if not mappings is Dictionary:
		return
	var areas: Dictionary[String, PackedStringArray] = {}
	for folder: Variant in mappings:
		if not (folder is String and _is_string_array(mappings[folder])):
			return
		areas[folder] = PackedStringArray(mappings[folder])
	area_mappings = areas


func _replace(message: Dictionary) -> bool:
	var ids: Variant = message.get("agents")
	var meta: Variant = message.get("agentMeta")
	var folders: Variant = message.get("folderNames")
	var machines: Variant = message.get("machineIds")
	if not (ids is Array and meta is Dictionary and folders is Dictionary and machines is Dictionary):
		return false
	for id: Variant in ids:
		if not _is_integer(id):
			return false
	var replaced: Dictionary[int, Agent] = {}
	for value: Variant in ids:
		var id := int(value)
		var key := str(id)
		var agent: Agent = agents.get(id)
		if agent == null:
			agent = Agent.new(id)
		agent.reset_activity()
		var machine: Variant = machines.get(key)
		agent.machine_id = machine if machine is String else LOCAL_MACHINE_ID
		var folder: Variant = folders.get(key)
		agent.folder_name = folder if folder is String else ""
		var seat_meta: Variant = meta.get(key)
		if seat_meta is Dictionary:
			_read_look(agent, seat_meta)
			agent.seat_id = seat_meta.seatId if seat_meta.get("seatId") is String else ""
		replaced[id] = agent
	agents = replaced
	snapshots += 1
	return true


func _add(message: Dictionary) -> bool:
	var id: Variant = message.get("id")
	var machine: Variant = message.get("machineId", LOCAL_MACHINE_ID)
	var folder: Variant = message.get("folderName", "")
	if not (_is_integer(id) and machine is String and folder is String):
		return false
	if agents.has(int(id)):
		return false
	var agent := Agent.new(int(id))
	agent.machine_id = machine
	agent.folder_name = folder
	_read_look(agent, message)
	agents[agent.id] = agent
	return true


func _remove(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	agents.erase(agent.id)
	return true


func _set_status(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	var status: Variant = message.get("status")
	var awaiting_input: Variant = message.get("awaitingInput", false)
	if agent == null or not (status in ["active", "waiting"] and awaiting_input is bool):
		return false
	if status == "active":
		agent.is_active = true
		_leave(agent, Wait.WAITING_FOR_INPUT)
	else:
		agent.is_active = false
		if awaiting_input:
			_join(agent, Wait.WAITING_FOR_INPUT)
		else:
			_leave(agent, Wait.WAITING_FOR_INPUT)
	return true


func _start_tool(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	var label: Variant = message.get("status")
	var tool: Variant = message.get("toolName")
	var permission_active: Variant = message.get("permissionActive", false)
	if agent == null or not (message.get("toolId") is String and label is String and permission_active is bool):
		return false
	if tool != null and not tool is String:
		return false
	agent.tool_name = tool if tool is String else _tool_of_label(label)
	agent.is_active = true
	_leave(agent, Wait.WAITING_FOR_INPUT)
	if not permission_active:
		_leave(agent, Wait.PERMISSION_REQUEST)
	return true


func _clear_tools(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	agent.tool_name = ""
	_leave(agent, Wait.PERMISSION_REQUEST)
	return true


func _request_permission(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	_join(agent, Wait.PERMISSION_REQUEST)
	return true


func _clear_permission(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	_leave(agent, Wait.PERMISSION_REQUEST)
	return true


## The agent `message` is about, or null when its id is malformed or names no agent here.
func _agent_of(message: Dictionary) -> Agent:
	var id: Variant = message.get("id")
	return agents.get(int(id)) if _is_integer(id) else null


static func _read_look(agent: Agent, source: Dictionary) -> void:
	var palette: Variant = source.get("palette")
	var hue_shift: Variant = source.get("hueShift")
	if _is_integer(palette) and palette >= 0:
		agent.palette = int(palette)
	if _is_integer(hue_shift):
		agent.hue_shift = int(hue_shift)


static func _join(agent: Agent, wait: Wait) -> void:
	if agent.wait != Wait.PERMISSION_REQUEST:
		agent.wait = wait


static func _leave(agent: Agent, wait: Wait) -> void:
	if agent.wait == wait:
		agent.wait = Wait.NONE


static func _tool_of_label(label: String) -> String:
	for prefix in LABEL_TOOLS:
		if label.begins_with(prefix):
			return LABEL_TOOLS[prefix]
	var end := 0
	while end < label.length() and not LABEL_WORD_ENDS.contains(label[end]):
		end += 1
	return label.left(end)


static func _is_integer(value: Variant) -> bool:
	if value is int:
		return true
	return value is float and is_finite(value) and absf(value) <= MAX_SAFE_INTEGER and value == floorf(value)


static func _is_string_array(value: Variant) -> bool:
	if not value is Array:
		return false
	for item: Variant in value:
		if not item is String:
			return false
	return true
