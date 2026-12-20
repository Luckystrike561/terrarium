extends SceneTree

## Runs the Godot client's test suites headless and quits with 1 when a test
## failed, 0 when every one passed. Each suite is a Node added to the tree,
## every method of it named `test_*` a test that returns the failures it
## found, awaiting frames if it needs time to pass.
##
##     godot --headless --fixed-fps 60 --path godot --script res://tests/run_tests.gd

const SUITES: Array[String] = ["res://tests/office3d_placement_test.gd", "res://tests/office3d_modular_test.gd"]
const TEST_PREFIX := "test_"


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var tests := 0
	var failed := 0
	for path in SUITES:
		var script: GDScript = load(path)
		if script == null or not script.can_instantiate():
			print("[godot:test] FAIL %s does not load" % path)
			quit(1)
			return
		var suite: Node = script.new()
		root.add_child(suite)
		for method in suite.get_method_list():
			var test_name: String = method.name
			if not test_name.begins_with(TEST_PREFIX):
				continue
			tests += 1
			var started := Time.get_ticks_msec()
			var failures: PackedStringArray = await suite.call(test_name)
			var took := "(%d ms)" % (Time.get_ticks_msec() - started)
			if failures.is_empty():
				print("[godot:test] ok   %s %s" % [test_name, took])
				continue
			failed += 1
			print("[godot:test] FAIL %s %s" % [test_name, took])
			for failure in failures:
				print("[godot:test]      %s" % failure)
		suite.free()
	print("[godot:test] %d of %d tests passed" % [tests - failed, tests])
	quit(1 if failed > 0 or tests == 0 else 0)
