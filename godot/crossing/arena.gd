extends Node3D

const RigCamera := preload("res://rig_camera.gd")
const Art := preload("res://crossing/visuals.gd")
const Fighter := preload("res://crossing/fighter.gd")
const Batch := preload("res://crossing/mesh_batch.gd")
const IMPACT_COLORS := {
	"hit": Color("#ffc27a"), "parry": Color("#ffe5ae"), "fall": Color("#ff9b66"),
	"shrine": Color("#a9e6b1"), "hurt": Color("#ed775d"), "perfect": Color("#8bfde4")
}

var _page: JavaScriptObject
var _debug := false
var _map: Dictionary = {}
var _gates: Array[Node3D] = []
var _trial_flame: MeshInstance3D
var _beacon_flame: MeshInstance3D
var _fighters: Dictionary = {}
var _effects: Dictionary = {}
var _sounds: Dictionary = {}
var _sparks: Batch
var _game_key := ""
var _event_cursor := 0
var _cue_advance := 0.0

@onready var _camera: Camera3D = $Camera
@onready var _sound: AudioStreamPlayer = $Sound
@onready var _wind: AudioStreamPlayer = $Wind


func _ready() -> void:
	set_process(false)
	if not OS.has_feature("web"):
		return
	_page = JavaScriptBridge.get_interface("lastCrossing")
	if not _page:
		return
	var rig: Variant = JSON.parse_string(_page.ready())
	if not rig is Dictionary:
		return
	_cue_advance = maxf(0.0, (float(rig.get("presentationDelay", 150)) - 150.0) * .03)
	_debug = bool(_page.debug)
	if bool(_page.fitWindow):
		get_viewport().size_changed.connect(_fit_projection.bind(rig))
		_fit_projection(rig)
	else:
		RigCamera.configure(_camera, rig)
	RenderingServer.set_default_clear_color(Color("#62818c"))
	_camera_pose(-30)
	_map = Art.new().build($Fortress, rig.floors, rig.walls)
	if rig.has("trialPoint") and rig.has("beaconPoint"):
		_trial_flame = Art.landmark($Fortress, Vector3(rig.trialPoint.x, 0, rig.trialPoint.z), false)
		_beacon_flame = Art.landmark($Fortress, Vector3(rig.beaconPoint.x, 0, rig.beaconPoint.z), true)
		for step in range(3):
			var lantern := Art.mesh($Fortress, Art.faceted(6, 2), Art.paint("#be92eb", true),
				Vector3(41.34, .36, 3.18 + step * 1.12))
			lantern.scale = Vector3(.24, .36, .22)
	var spark_paint := Art.paint("#ffffff", true)
	spark_paint.vertex_color_use_as_albedo = true
	_sparks = Batch.new($Effects, BoxMesh.new(), spark_paint,
		AABB(Vector3(-40, -10, -12), Vector3(120, 18, 24)), true)
	_sounds = {
		"light": Art.tone(330, 96, .15, .45), "heavy": Art.tone(230, 63, .25, .57),
		"thrust": Art.tone(490, 140, .14, .34), "crescent": Art.tone(275, 76, .28, .45),
		"jump": Art.tone(140, 75, .11, .18), "trial": Art.tone(240, 178, .62, .1),
		"dodge": Art.tone(220, 82, .20, .65), "warning": Art.tone(120, 111, .20, .04),
		"parry": Art.tone(720, 530, .29, .08), "hit": Art.tone(170, 80, .15, .46),
		"fall": Art.tone(149, 39, .37, .37), "hurt": Art.tone(103, 55, .25, .48),
		"shrine": Art.tone(433, 634, .85, .01),
		"perfect": Art.tone(1040, 620, .32, .08), "riposte": Art.tone(410, 81, .22, .44)
	}
	_wind.stream = Art.wind()
	set_process(true)


func _fit_projection(rig: Dictionary) -> void:
	var size := get_viewport().get_visible_rect().size
	if size.x <= 0.0 or size.y <= 0.0:
		return
	RigCamera.configure(_camera, {
		"screenId": rig.screenId,
		"screenWidth": size.x,
		"screenHeight": size.y,
		"worldWidth": size.x * float(rig.screens),
		"worldHeight": size.y
	})


func _process(_delta: float) -> void:
	var encoded: String = _page.takeFrame()
	if encoded.is_empty():
		return
	var frame: Variant = JSON.parse_string(encoded)
	if not frame is Dictionary:
		return
	var key := "%s:%s" % [frame.session, frame.epoch]
	if _game_key != key:
		_game_key = key
		_event_cursor = 0
		_effects.clear()
		for fighter: Node3D in _fighters.values():
			fighter.visible = false
	var sound_on: bool = _page.soundEnabled()
	if sound_on and not _wind.playing:
		_wind.play()
	elif not sound_on and _wind.playing:
		_wind.stop()
	_camera_pose(float(frame.camera.x), float(frame.camera.get("z", 0)))
	var time := float(frame.gameTick)
	_update_map(frame, time)
	_actor(frame.player, time)
	for enemy: Dictionary in frame.enemies:
		_actor(enemy, time)
	_particles(frame.events, float(frame.renderTick), sound_on)
	_page.didPresent(_projection() if _debug else "")


func _camera_pose(x: float, z := 0.0) -> void:
	var target := Vector3(x, 1.40, z - .02)
	_camera.position = target + Vector3(0, 6.05, 11.25)
	_camera.look_at(target)


func _actor(state: Dictionary, tick: float) -> void:
	var id := int(state.id)
	var model: Fighter = _fighters.get(id)
	if not model:
		model = Fighter.new()
		$Actors.add_child(model)
		model.build(state.kind, bool(state.get("trial", false)))
		_fighters[id] = model
	model.pose(state, tick, _cue_advance)


func _update_map(frame: Dictionary, tick: float) -> void:
	if _trial_flame:
		var trial: Dictionary = frame.get("trial", {})
		var status: String = trial.get("status", "ready")
		var trial_paint := _trial_flame.material_override as StandardMaterial3D
		var glow := Color("#ffe39e" if status == "cleared" else "#f2b2ee" if status == "active" else "#cc9afb")
		if trial_paint.albedo_color != glow:
			trial_paint.albedo_color = glow
		_trial_flame.scale.y = .58 + sin(tick * .45) * .08
		var lit := bool(frame.get("beacon", {}).get("lit", false))
		_beacon_flame.visible = lit
		if lit:
			_beacon_flame.scale = Vector3(.72, 1.1 + sin(tick * .40) * .15, .72)
			var beacon_paint := _beacon_flame.material_override as StandardMaterial3D
			if beacon_paint.albedo_color != Color("#ffd782"):
				beacon_paint.albedo_color = Color("#ffd782")
	for flag: Node3D in _map.banners:
		flag.rotation.x = -.07 + sin(tick * .087 + flag.position.x) * .17
		flag.rotation.z = sin(tick * .075 + flag.position.x) * .044
	for flame: Node3D in _map.lamps:
		flame.scale.y = .47 + sin(tick * .82 + flame.position.x) * .1
		flame.rotation.z = sin(tick * .54 + flame.position.x) * .19
	for i in range(frame.gates.size()):
		var gate: Dictionary = frame.gates[i]
		if i == _gates.size():
			_gates.append(Art.make_gate($Fortress, float(gate.x), float(gate.width)))
		var opened: Variant = gate.openedAt
		_gates[i].position.y = 0.0 if opened == null else smoothstep(0.0, 22.0, tick - float(opened)) * 3.8


func _particles(events: Array, tick: float, sound_on: bool) -> void:
	for event: Dictionary in events:
		var id := int(event.id)
		if id <= _event_cursor:
			continue
		_event_cursor = id
		if tick - float(event.tick) > 12.0:
			continue
		if sound_on and _sounds.has(event.kind):
			_sound.stream = _sounds[event.kind]
			_sound.play()
		if IMPACT_COLORS.has(event.kind):
			_effects[id] = event
	_sparks.begin(_effects.size() * 14)
	for id in _effects.keys():
		var event: Dictionary = _effects[id]
		var age := clampf((tick - float(event.tick)) / 12, 0, 1)
		if age >= 1:
			_effects.erase(id)
			continue
		var strong: bool = event.kind in ["perfect", "fall"]
		var tint: Color = IMPACT_COLORS[event.kind]
		for spark in range(14 if strong else 8):
			var a := float(id) + spark * 2.4
			var base := Vector3(event.x, 1.0, event.z)
			var offset := Vector3(cos(a) * age, sin(a * .71) * age + sin(age * PI) * .72, sin(a) * age * .65)
			var size := Basis(Vector3.UP, -a).scaled_local(Vector3(.22, .052, .052) * (1.25 - age))
			_sparks.append(Transform3D(size, base + offset * (1.45 if strong else 1.0)), tint)
	_sparks.finish()


func _projection() -> String:
	var size := get_viewport().get_visible_rect().size
	var points := {}
	for id in _fighters:
		var model: Node3D = _fighters[id]
		if model.visible:
			var p := _camera.unproject_position(model.global_position + Vector3.UP) / size
			points[id] = [p.x, p.y]
	return JSON.stringify(points)
