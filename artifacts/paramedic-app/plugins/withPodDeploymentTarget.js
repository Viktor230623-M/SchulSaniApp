const { withPodfile } = require("expo/config-plugins");

const MARKER = "# schulsaniapp: enforce the iOS deployment target for every Pod";

function patchPodfile(contents) {
  if (contents.includes(MARKER)) return contents;

  const postInstallEnd = /^(\s*)end\s*\nend\s*$/m;
  const match = postInstallEnd.exec(contents);
  if (!match) {
    throw new Error("Could not find the Podfile post_install block to enforce its deployment target.");
  }

  const indentation = `${match[1]}  `;
  const enforcement = [
    `${indentation}${MARKER}`,
    `${indentation}minimum_ios_version = Gem::Version.new(podfile_properties['ios.deploymentTarget'] || '15.1')`,
    `${indentation}installer.pods_project.targets.each do |pod_target|`,
    `${indentation}  pod_target.build_configurations.each do |build_configuration|`,
    `${indentation}    current_target = build_configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET']`,
    `${indentation}    if current_target && Gem::Version.new(current_target) < minimum_ios_version`,
    `${indentation}      build_configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = minimum_ios_version.to_s`,
    `${indentation}    end`,
    `${indentation}  end`,
    `${indentation}end`,
    "",
  ].join("\n");

  return contents.replace(postInstallEnd, (block, indent) => `${enforcement}${indent}end\nend`);
}

function withPodDeploymentTarget(config) {
  return withPodfile(config, (config) => {
    config.modResults.contents = patchPodfile(config.modResults.contents);
    return config;
  });
}

withPodDeploymentTarget.patchPodfile = patchPodfile;
module.exports = withPodDeploymentTarget;
