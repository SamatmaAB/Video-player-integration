extends RefCounted

const Art := preload("res://crossing/visuals.gd")


static func plate(parent: Node3D, points: PackedVector2Array, depth: float,
		paint: Material, at: Vector3) -> MeshInstance3D:
	var mesh := SurfaceTool.new()
	mesh.begin(Mesh.PRIMITIVE_TRIANGLES)
	var cap := Geometry2D.triangulate_polygon(points)
	for i in range(0, cap.size(), 3):
		for side in [-1.0, 1.0]:
			for j in range(3):
				var p := points[cap[i + (2 - j if side > 0 else j)]]
				mesh.add_vertex(Vector3(p.x, p.y, depth * side))
	for i in points.size():
		var a := points[i]
		var b := points[(i + 1) % points.size()]
		var low_a := Vector3(a.x, a.y, -depth)
		var low_b := Vector3(b.x, b.y, -depth)
		var high_a := Vector3(a.x, a.y, depth)
		var high_b := Vector3(b.x, b.y, depth)
		for p in [low_a, high_a, low_b, high_a, high_b, low_b]:
			mesh.add_vertex(p)
	mesh.generate_normals()
	return Art.mesh(parent, mesh.commit(), paint, at)


static func blade(arm: Node3D, kind: String, steel: Material, trim: Material, grip: Material) -> void:
	var length := {"captain": 1.44, "shield": .84, "scout": .92, "player": 1.15}
	var width := {"captain": .14, "shield": .075, "scout": .085, "player": .071}
	var l: float = length[kind]
	var w: float = width[kind]
	var bend := .16 if kind == "scout" else .035
	var guard := Art.box(arm, Vector3(w * 3.8, .067, .075), trim, Vector3(0, -.56, .16))
	guard.rotation.y = -.15
	Art.box(arm, Vector3(.078, .08, .21), grip, Vector3(0, -.56, .031))
	Art.box(arm, Vector3(.105, .092, .06), trim, Vector3(0, -.56, -.09))
	var forged := plate(arm, PackedVector2Array([
		Vector2(-w, 0), Vector2(w, 0), Vector2(w, l * .68),
		Vector2(bend, l), Vector2(bend - w, l * .81)
	]), .021, steel, Vector3(0, -.555, .18))
	forged.rotation.x = PI / 2.0


static func shield(arm: Node3D, captain: bool, enamel: Material, rim: Material,
		crest: Material) -> void:
	var profile := PackedVector2Array([
		Vector2(-.37, .32), Vector2(-.19, -.33), Vector2(0, -.51),
		Vector2(.19, -.33), Vector2(.37, .32), Vector2(0, .42)
	])
	var center := Vector3(-.04, -.33, .22)
	var guard := plate(arm, profile, .055, rim, center)
	if captain:
		guard.scale = Vector3(.83, .83, 1)
	plate(guard, profile, .024, enamel, Vector3(0, 0, .052)).scale = Vector3(.84, .83, 1)
	plate(guard, PackedVector2Array([
		Vector2(-.15, .01), Vector2(0, -.15), Vector2(.15, .01), Vector2(0, .19)
	]), .026, crest, Vector3(0, 0, .09))
	for x in [-.26, .26]:
		Art.box(guard, Vector3(.052, .052, .04), crest, Vector3(x, .24, .09))


static func helmet(body: Node3D, kind: String, cloth: Material, trim: Material,
		steel: Material, shadow: Material) -> void:
	var skull := Art.mesh(body, Art.faceted(8, 3), cloth, Vector3(0, 1.85, .018))
	skull.scale = Vector3(.60, .59, .55)
	plate(body, PackedVector2Array([
		Vector2(-.23, .11), Vector2(-.18, -.14), Vector2(0, -.23),
		Vector2(.18, -.14), Vector2(.23, .11)
	]), .035, steel if kind in ["shield", "captain"] else shadow, Vector3(0, 1.80, .241))
	Art.box(body, Vector3(.34, .046, .026), shadow, Vector3(0, 1.862, .29))
	Art.box(body, Vector3(.41, .045, .052), trim, Vector3(0, 1.911, .261))
	match kind:
		"player":
			for side in [-1.0, 1.0]:
				var fold := Art.box(body, Vector3(.075, .37, .21), cloth,
					Vector3(side * .235, 1.765, .12))
				fold.rotation.z = side * -.16
			Art.box(body, Vector3(.48, .14, .47), trim, Vector3(0, 1.61, .028))
		"scout":
			Art.box(body, Vector3(.45, .13, .46), trim, Vector3(0, 1.66, .035))
		"shield":
			Art.box(body, Vector3(.063, .25, .058), trim, Vector3(0, 1.81, .30))
			for x in [-.12, .12]:
				Art.box(body, Vector3(.036, .071, .018), shadow, Vector3(x, 1.74, .30))
		"captain":
			for side in [-1.0, 1.0]:
				var ridge := Art.box(body, Vector3(.09, .23, .33), trim,
					Vector3(side * .19, 2.01, .018))
				ridge.rotation.z = -side * .30
			Art.box(body, Vector3(.10, .36, .39), cloth, Vector3(0, 2.08, -.015))


static func cloak(parent: Node3D, kind: String, cloth: Material, trim: Material) -> void:
	var width := .26 if kind == "scout" else .38
	var length := .55 if kind == "scout" else .91
	for side in [-1.0, 1.0]:
		var edge := plate(parent, PackedVector2Array([
			Vector2(0, 0), Vector2(-width, -.07), Vector2(-width * 1.26, -length * .93),
			Vector2(-.035, -length), Vector2(0, -length * .78)
		]), .025, cloth, Vector3.ZERO)
		edge.scale.x = -side
		edge.rotation.y = side * .22
		var hem := Art.box(parent, Vector3(.036, length * .86, .056), trim,
			Vector3(side * width, -length * .5, -.07))
		hem.rotation.z = side * .12
