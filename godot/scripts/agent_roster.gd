class_name AgentRoster
extends RefCounted

## The agents as the runtime last reported them over the protocol: who is in
## the office, on which floor, with which palette and saved seat, what each
## is doing and the speech bubble over it, read as the current client reads
## and keeps it. existingAgents is the whole set, sent each time the
## transport opens, so it replaces the roster, and the activity of an agent
## it keeps starts over from the replay the server sends after it. A message
## that is not well formed, or that is about an agent the roster does not
## hold, changes nothing.

## What an agent waits on the human for, as the current client's CTO queue
## keeps it: one reason at a time, a permission request outranking waiting
## for input.
enum Wait { NONE, PERMISSION_REQUEST, WAITING_FOR_INPUT }
## The speech bubble over an agent: a permission request's, which stays
## until resolved, or a turn end's, which runs down on its own unless the
## agent waits for input.
enum Bubble { NONE, PERMISSION, TURN_END }

const LOCAL_MACHINE_ID := "local"
## How long a turn end's bubble stays, as the current client keeps it.
const WAITING_BUBBLE_DURATION_SEC := 2.0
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


## One foreground tool of an agent's turn, as the activity label reads it.
class Tool:
	var id: String
	## The activity label the runtime sent with it.
	var label: String
	var is_done := false
	## Its permission request is pending.
	var is_permission_wait := false

	func _init(tool_id: String, tool_label: String, permission_wait: bool) -> void:
		id = tool_id
		label = tool_label
		is_permission_wait = permission_wait


class Agent:
	var id: int
	## The floor it works on.
	var machine_id := LOCAL_MACHINE_ID
	## The server's palette for it, or -1 when the server sent none.
	var palette := -1
	var hue_shift := 0
	## The seat saved for it, or "".
	var seat_id := ""
	## Its folder, or the name its module gave it.
	var folder_name := ""
	## Its module's one-line summary of what it works on, or "".
	var task := ""
	## Its name as a teammate, or "".
	var agent_name := ""
	var is_team_lead := false
	## Its context window's use as of its newest turn: 0 before it took one.
	var context_tokens := 0
	var max_context_tokens := 0
	var is_active := true
	## The tool it last started, or "" once its tools cleared.
	var tool_name := ""
	## Its foreground tools this turn, in the order they started.
	var tools: Array[Tool] = []
	var wait := Wait.NONE
	var bubble := Bubble.NONE
	## The turn end its bubble shows waits for input.
	var is_awaiting_input := false
	## What is left of a turn end's bubble.
	var bubble_timer_sec := 0.0

	func _init(agent_id: int) -> void:
		id = agent_id

	## Back to how the current client creates a character: active, no tool,
	## waiting on nothing, no bubble.
	func reset_activity() -> void:
		is_active = true
		tool_name = ""
		tools.clear()
		wait = Wait.NONE
		bubble = Bubble.NONE
		is_awaiting_input = false
		bubble_timer_sec = 0.0

	## The current client's showPermissionBubble and clearPermissionBubble.
	func show_permission_bubble() -> void:
		bubble = Bubble.PERMISSION
		bubble_timer_sec = 0.0

	func clear_permission_bubble() -> void:
		if bubble == Bubble.PERMISSION:
			bubble = Bubble.NONE
			bubble_timer_sec = 0.0

	func find_tool(tool_id: String) -> Tool:
		for tool in tools:
			if tool.id == tool_id:
				return tool
		return null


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
		"agentToolDone":
			return _finish_tool(message)
		"agentToolsClear":
			return _clear_tools(message)
		"agentToolPermission":
			return _request_permission(message)
		"agentToolPermissionClear":
			return _clear_permission(message)
		"agentTeamInfo":
			return _read_team(message)
		"agentContextUsage":
			return _read_context_usage(message)
		"agentInfo":
			return _read_info(message)
	return false


## Runs every turn end's bubble down by `seconds`, but an agent's waiting for
## input, which the current client keeps while the agent is queued at the
## CTO's door. True when a bubble ran down at all.
func advance(seconds: float) -> bool:
	var has_run := false
	for agent in agents.values():
		if agent.bubble != Bubble.TURN_END:
			continue
		if agent.is_awaiting_input and agent.wait == Wait.WAITING_FOR_INPUT:
			continue
		has_run = true
		agent.bubble_timer_sec -= seconds
		if agent.bubble_timer_sec <= 0:
			agent.bubble = Bubble.NONE
			agent.bubble_timer_sec = 0.0
	return has_run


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
		if not is_integer(id):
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
	if not (is_integer(id) and machine is String and folder is String):
		return false
	if agents.has(int(id)):
		return false
	var agent := Agent.new(int(id))
	agent.machine_id = machine
	agent.folder_name = folder
	_read_look(agent, message)
	_read_teammate(agent, message)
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
		return true
	agent.is_active = false
	if awaiting_input:
		_join(agent, Wait.WAITING_FOR_INPUT)
	else:
		_leave(agent, Wait.WAITING_FOR_INPUT)
	agent.bubble = Bubble.TURN_END
	agent.is_awaiting_input = awaiting_input
	agent.bubble_timer_sec = WAITING_BUBBLE_DURATION_SEC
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
	if agent.find_tool(message.toolId) == null:
		agent.tools.append(Tool.new(message.toolId, label, permission_active))
	agent.tool_name = tool if tool is String else _tool_of_label(label)
	agent.is_active = true
	_leave(agent, Wait.WAITING_FOR_INPUT)
	if not permission_active:
		_leave(agent, Wait.PERMISSION_REQUEST)
		agent.clear_permission_bubble()
	return true


func _finish_tool(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	var tool_id: Variant = message.get("toolId")
	if agent == null or not tool_id is String:
		return false
	var tool := agent.find_tool(tool_id)
	if tool == null:
		return false
	tool.is_done = true
	return true


func _clear_tools(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	agent.tool_name = ""
	agent.tools.clear()
	_leave(agent, Wait.PERMISSION_REQUEST)
	agent.clear_permission_bubble()
	return true


func _request_permission(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	for tool in agent.tools:
		if not tool.is_done:
			tool.is_permission_wait = true
	_join(agent, Wait.PERMISSION_REQUEST)
	agent.show_permission_bubble()
	return true


func _clear_permission(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	for tool in agent.tools:
		tool.is_permission_wait = false
	_leave(agent, Wait.PERMISSION_REQUEST)
	agent.clear_permission_bubble()
	return true


## Team metadata replaces the agent's: a field the message lacks is cleared, as the current client clears it.
func _read_team(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	var agent_name: Variant = message.get("agentName", "")
	var is_team_lead: Variant = message.get("isTeamLead", false)
	if agent == null or not (agent_name is String and is_team_lead is bool):
		return false
	agent.agent_name = agent_name
	agent.is_team_lead = is_team_lead
	return true


func _read_context_usage(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	var tokens: Variant = message.get("contextTokens")
	var max_tokens: Variant = message.get("maxContextTokens")
	if agent == null or not (is_integer(tokens) and is_integer(max_tokens)):
		return false
	if tokens < 0 or max_tokens <= 0:
		return false
	agent.context_tokens = int(tokens)
	agent.max_context_tokens = int(max_tokens)
	return true


## `name` replaces the agent's folder and `task` its task. A field the message lacks is left as it was.
func _read_info(message: Dictionary) -> bool:
	var agent := _agent_of(message)
	if agent == null:
		return false
	for field in ["name", "task"]:
		if message.has(field) and not message[field] is String:
			return false
	if message.has("name"):
		agent.folder_name = message.name
	if message.has("task"):
		agent.task = message.task
	return true


## A teammate takes its lead's folder and is labelled by its name, as the
## current client labels it. Neither field is in the protocol's contract,
## but the runtime sends both.
func _read_teammate(agent: Agent, message: Dictionary) -> void:
	var lead_id: Variant = message.get("parentAgentId")
	if message.get("isTeammate") != true or not is_integer(lead_id):
		return
	var lead: Agent = agents.get(int(lead_id))
	agent.folder_name = lead.folder_name if lead != null else ""
	var teammate_name: Variant = message.get("teammateName")
	agent.agent_name = teammate_name if teammate_name is String else ""


## The agent `message` is about, or null when its id is malformed or names no agent here.
func _agent_of(message: Dictionary) -> Agent:
	var id: Variant = message.get("id")
	return agents.get(int(id)) if is_integer(id) else null


static func _read_look(agent: Agent, source: Dictionary) -> void:
	var palette: Variant = source.get("palette")
	var hue_shift: Variant = source.get("hueShift")
	if is_integer(palette) and palette >= 0:
		agent.palette = int(palette)
	if is_integer(hue_shift):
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


## Whether a parsed JSON value is an integer a JSON number carries exactly.
static func is_integer(value: Variant) -> bool:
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
