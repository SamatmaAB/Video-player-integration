extends Node3D

const Art := preload("res://crossing/visuals.gd")
const Gear := preload("res://crossing/fighter_gear.gd")
const SWINGS := {
	"light": [Vector3(-.68, -1.75, -.50), Vector3(-1.04, 1.62, -.35)],
	"heavy": [Vector3(-2.45, -.29, -.63), Vector3(.28, .88, -.24)],
	"thrust": [Vector3(-.76, -.66, -.82), Vector3(-1.61, .03, -.14)],
	"crescent": [Vector3(-.63, -2.05, -.83), Vector3(-.79, 2.25, -.51)],
	"riposte": [Vector3(-1.05, -.35, -.77), Vector3(-1.63, .12, -.25)],
	"rush": [Vector3(-.78, -1.51, -.54), Vector3(-1.12, 1.42, -.59)],
	"guard": [Vector3(-2.08, -.39, -.58), Vector3(-.44, .7, -.47)],
	"breaker": [Vector3(-.55, -.72, -.41), Vector3(-1.35, .48, -.50)],
	"sweep": [Vector3(-.83, -1.83, -.78), Vector3(-1.17, 1.92, -.41)],
	"lunge": [Vector3(-.57, -.70, -.72), Vector3(-1.56, .12, -.2)]
}

var _body: Node3D
var _legs: Array[Node3D] = []
var _arm: Node3D
var _left_arm: Node3D
var _cape: Node3D
var _signal: MeshInstance3D
var _signal_paint: StandardMaterial3D
var _trail: MeshInstance3D
var _wide_arc: ImmediateMesh
var _thrust_arc: ImmediateMesh
var _trail_paint: StandardMaterial3D
var _shadow: MeshInstance3D
var _hp_fill: MeshInstance3D
var _player: bool
var _size: float


func build(kind: String, trial := false) -> void:
	var warden := kind == "warden"
	if warden:
		kind = "captain"
	_player = kind == "player"
	var main := Art.paint({"player":"#214f55", "scout":"#762d25", "shield":"#364351", "captain":"#49262a"}[kind])
	var lining := Art.paint({"player":"#80c5b9", "scout":"#e8805a", "shield":"#a2b0c4", "captain":"#d9ab57"}[kind])
	if warden:
		main.albedo_color = Color("#282c55")
		lining.albedo_color = Color("#c9d8ef")
	elif trial:
		main.albedo_color = Color("#393050")
		lining.albedo_color = Color("#d5a6e9")
	var steel := Art.paint("#d9e9e9")
	steel.metallic = .28
	var dark := Art.paint("#1e282e")
	var hide := Art.paint("#624438")
	_size = 1.33 if kind == "captain" else (1.06 if kind == "shield" else 1.0)
	_shadow = Art.mesh(self, Art.faceted(14, 2), Art.paint("#3b4743", true), Vector3(0, .035, 0))
	_shadow.scale = Vector3(.93 * _size, .025, .58 * _size)
	_body = Node3D.new()
	_body.scale = Vector3.ONE * _size
	add_child(_body)

	for side in [-1, 1]:
		var leg := _pivot(_body, Vector3(side * .17, .79, 0))
		Art.box(leg, Vector3(.25, .36, .26), hide, Vector3(0, -.18, 0))
		Art.box(leg, Vector3(.25, .29, .27), dark, Vector3(0, -.47, .018))
		Art.box(leg, Vector3(.205, .19, .055), lining, Vector3(0, -.44, .153))
		Art.box(leg, Vector3(.28, .14, .36), dark, Vector3(0, -.64, .045))
		_legs.append(leg)
	var chest := Art.mesh(_body, Art.faceted(6, 2), main, Vector3(0, 1.17, 0))
	chest.scale = Vector3(.78, .82, .53)
	Art.box(_body, Vector3(.59, .11, .49), hide, Vector3(0, .87, 0))
	Art.box(_body, Vector3(.17, .105, .05), lining, Vector3(0, .87, .255))
	var sash := Art.box(_body, Vector3(.085, .61, .044), lining, Vector3(.01, 1.18, .254))
	sash.rotation.z = -.62 if _player or kind == "scout" else 0.0
	if kind in ["shield", "captain"]:
		for row in range(3):
			Art.box(_body, Vector3(.52 - .06 * row, .105, .07), dark,
				Vector3(0, 1.3 - .13 * row, .259))
			Art.box(_body, Vector3(.48 - .06 * row, .034, .08), lining,
				Vector3(0, 1.34 - .13 * row, .269))
	Gear.helmet(_body, kind, main, lining, steel, dark)

	_left_arm = _pivot(_body, Vector3(-.40, 1.45, 0))
	_arm = _pivot(_body, Vector3(.40, 1.45, 0))
	for arm in [_left_arm, _arm]:
		var pad := Art.mesh(arm, Art.faceted(6, 2), lining, Vector3.ZERO)
		pad.scale = Vector3(.46, .35, .48) if kind in ["captain", "shield"] else Vector3(.31, .25, .38)
		Art.box(arm, Vector3(.22, .49, .24), main, Vector3(0, -.26, 0))
		Art.box(arm, Vector3(.21, .17, .22), hide, Vector3(0, -.55, .024))
	Gear.blade(_arm, kind, steel, lining, hide)
	if kind in ["shield", "captain"]:
		Gear.shield(_left_arm, kind == "captain", main, steel, lining)

	_cape = _pivot(_body, Vector3(0, 1.52, -.245))
	Gear.cloak(_cape, kind, main, lining)
	_signal_paint = Art.paint("#f3a45c", true)
	_signal_paint.cull_mode = BaseMaterial3D.CULL_DISABLED
	_signal_paint.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_signal = Art.mesh(self, _arc(), _signal_paint, Vector3(0, .067, 0))
	_signal.visible = false
	_trail_paint = _signal_paint.duplicate()
	_wide_arc = _arc(.24)
	_thrust_arc = _arc(.38, .22)
	_trail = Art.mesh(self, _wide_arc, _trail_paint, Vector3(0, 1.08 * _size, 0))
	_trail.visible = false

	var health := _pivot(self, Vector3(0, 2.43 * _size, 0))
	var plate := Art.box(health, Vector3(.89, .067, .055), Art.paint("#322a28", true), Vector3.ZERO)
	_hp_fill = Art.box(health, Vector3(.83, .051, .06), Art.paint("#d59767", true), Vector3(0, 0, .01))
	_hp_fill.visible = not _player
	plate.visible = not _player


func pose(state: Dictionary, tick: float, cue_advance := 0.0) -> void:
	position = Vector3(float(state.x), float(state.get("y", 0)), float(state.z))
	var age := maxf(0, tick - float(state.since))
	var facing := float(state.facing)
	var action: String = state.action
	visible = _player or state.hp > 0 or (action == "dead" and age < 24.0)
	if not visible:
		return
	var is_moving: bool = state.moving
	var running := bool(state.get("running", false))
	var cycle := sin(tick * (.58 if running else .34)) if is_moving else sin(tick * .064) * .06
	_body.rotation = Vector3(0, facing * 1.04, 0)
	_body.position.y = .039 * absf(cycle)
	_legs[0].rotation.x = cycle * .66
	_legs[1].rotation.x = -cycle * .66
	_arm.rotation = Vector3(-.10 + cycle * .23, 0, -.18)
	_left_arm.rotation = Vector3(.16 - cycle * .24, 0, .17)
	_cape.rotation.x = -.18 - absf(cycle) * .42 + sin(tick * .21) * .11
	if running:
		_body.rotation.z = -facing * .14
		_cape.rotation.x -= .27
	_signal.visible = false
	_trail.visible = false
	_shadow.visible = action != "falling" and position.y == 0.0

	if SWINGS.has(action) and state.has("move"):
		var move: Dictionary = state.move
		var impact := float(move.impact)
		var duration := float(move.duration)
		var charge := smoothstep(0.0, impact, age)
		var follow := smoothstep(impact - 1.0, impact + 3.0, age)
		var recover := smoothstep(impact + 3.0, duration, age)
		var swing: Array = SWINGS[action]
		_arm.rotation = _arm.rotation.lerp(Vector3(swing[0]), charge).lerp(Vector3(swing[1]), follow).lerp(_arm.rotation, recover)
		_body.rotation.y += facing * (.37 * charge - .88 * follow) * (1.0 - recover)
		_body.rotation.z = facing * (.18 * charge - .37 * follow) * (1.0 - recover)
		_left_arm.rotation.x -= charge * .49 * (1.0 - recover)
		if action == "breaker":
			_left_arm.rotation.x -= follow * 1.21 * (1.0 - recover)
		_legs[0].rotation.x -= follow * .37 * (1.0 - recover)
		_cape.rotation.y = facing * (charge - follow * 1.65) * .58 * (1.0 - recover)
		_signal.visible = not _player and age < impact
		var range_size := float(move.range)
		_signal.scale = Vector3(range_size, 1.0, range_size)
		_signal.rotation.y = 0.0 if facing > 0 else PI
		var lead := impact - age
		var cue := lead <= 10.0 + cue_advance and lead > 5.0 + cue_advance
		_signal_paint.albedo_color = Color(1.0, .82 if cue else .44, .42 if cue else .19,
			.92 if cue else .28 + charge * .47)
		if action == "breaker" and not cue:
			_signal_paint.albedo_color.b = .72
		_trail.visible = age >= impact - 1.0 and age < impact + 5.0
		var narrow := action in ["thrust", "riposte", "lunge"]
		_trail.mesh = _thrust_arc if narrow else _wide_arc
		var reach := minf(3.2 if narrow else 2.4, range_size * .84)
		_trail.scale = Vector3(reach, 1.0, reach)
		_trail.rotation = Vector3(facing * .18, _signal.rotation.y if narrow else _signal.rotation.y + .36 - follow * .7, 0)
		var tint := Color("#a1fff0") if action == "riposte" else Color("#fff0b0" if _player else "#f89462")
		if action == "crescent":
			tint = Color("#ffb561")
		elif action == "thrust":
			tint = Color("#c1deff")
		tint.a = .68 * (1.0 - smoothstep(impact, impact + 5.0, age))
		_trail_paint.albedo_color = tint
	else:
		_cape.rotation.y = 0.0
	if action == "block":
		_arm.rotation = Vector3(-.76, -.56, -.68)
		_left_arm.rotation.x = -.94
	elif action == "dodge":
		var fraction := clampf(age / 13.0, 0, 1)
		_body.rotation.z = -facing * sin(fraction * PI) * .83
		_body.position.y = -sin(fraction * PI) * .45
	elif action == "evade":
		var lean := sin(clampf(age / 13.0, 0, 1) * PI)
		_body.position.y = -.23 * lean
		_body.rotation.x = .34 * lean
		_left_arm.rotation.x = -.37
	elif action == "jump":
		_legs[0].rotation.x = -.63
		_legs[1].rotation.x = .53
		_body.rotation.z = -facing * .21
		_left_arm.rotation.x = -.67
	elif action == "hurt":
		_body.rotation.z = facing * lerpf(.32, .08, smoothstep(0.0, 12.0, age))
		_arm.rotation.x = -.58
	elif action == "falling":
		_body.rotation.z = facing * minf(1.85, age * .095)
		_arm.rotation.x = -1.28
		_left_arm.rotation.x = -.93
	elif action == "dead":
		var fall := 1.0 if _player else smoothstep(0.0, 10.0, age)
		_body.rotation.z = facing * 1.42 * fall
		_body.position.y = .24 * fall

	var ratio := float(state.hp) / float(state.maxHp)
	_hp_fill.scale.x = maxf(.01, ratio)
	_hp_fill.position.x = -.415 * (1.0 - ratio)
	_hp_fill.get_parent().visible = not _player and state.hp > 0


func _pivot(parent: Node3D, at: Vector3) -> Node3D:
	var joint := Node3D.new()
	joint.position = at
	parent.add_child(joint)
	return joint


func _arc(thickness := .072, angle := 1.39) -> ImmediateMesh:
	var geometry := ImmediateMesh.new()
	geometry.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(20):
		var a := -angle + float(i) * angle / 10.0
		var b := a + angle / 10.0
		var i0 := Vector3(cos(a), 0, sin(a)) * (1.0 - thickness)
		var i1 := Vector3(cos(b), 0, sin(b)) * (1.0 - thickness)
		var o0 := Vector3(cos(a), 0, sin(a))
		var o1 := Vector3(cos(b), 0, sin(b))
		for point in [i0, o0, o1, i0, o1, i1]:
			geometry.surface_add_vertex(point)
	geometry.surface_end()
	return geometry
