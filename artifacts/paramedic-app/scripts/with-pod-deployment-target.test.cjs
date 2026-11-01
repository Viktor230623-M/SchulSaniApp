const test = require("node:test");
const assert = require("node:assert/strict");

const { patchPodfile } = require("../plugins/withPodDeploymentTarget");

const podfile = `platform :ios, '15.1'\ntarget 'App' do\n  post_install do |installer|\n    react_native_post_install(installer)\n  end\nend\n`;

test("enforces the configured iOS floor after React Native post install", () => {
  const patched = patchPodfile(podfile);
  assert.match(patched, /minimum_ios_version = Gem::Version\.new\(podfile_properties\['ios\.deploymentTarget'\] \|\| '15\.1'\)/);
  assert.match(patched, /build_configuration\.build_settings\['IPHONEOS_DEPLOYMENT_TARGET'\] = minimum_ios_version\.to_s/);
  assert.ok(patched.indexOf("react_native_post_install") < patched.indexOf("installer.pods_project.targets.each"));
});

test("patching is idempotent", () => {
  const once = patchPodfile(podfile);
  assert.equal(patchPodfile(once), once);
});

test("fails clearly when the generated post install block is missing", () => {
  assert.throws(() => patchPodfile("platform :ios, '15.1'\n"), /Could not find the Podfile post_install block/);
});
