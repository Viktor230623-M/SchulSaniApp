require "json"
require "minitest/autorun"
require "tmpdir"
require "fileutils"

# Only Apple's network, signing and Xcode actions are replaced. The lanes
# execute unchanged against a real temporary app.json.
class FastfileRunner
  attr_accessor :latest_build
  attr_reader :calls

  def initialize(path)
    @lanes = {}
    @calls = {}
    @latest_build = 9
    instance_eval(File.read(path), path)
  end

  def default_platform(*)
  end

  def platform(*)
    yield
  end

  def desc(*)
  end

  def lane(name, &block)
    @lanes[name] = block
  end

  def run(name)
    instance_exec(&@lanes.fetch(name))
  end

  def app_store_connect_api_key(**options)
    @calls[:api_key] = options
    { key_id: "test-key" }
  end

  def latest_testflight_build_number(**options)
    @calls[:latest_build] = options
    @latest_build
  end

  [:match, :update_code_signing_settings, :gym, :pilot].each do |action|
    define_method(action) { |**options| @calls[action] = options }
  end
end

module UI
  def self.user_error!(message)
    raise ArgumentError, message
  end

  def self.message(*)
  end
end

class FastfileTest < Minitest::Test
  def setup
    @directory = Dir.mktmpdir("testflight-lanes")
    FileUtils.mkdir_p(File.join(@directory, "fastlane"))
    @app_path = File.join(@directory, "app.json")
    File.write(@app_path, JSON.generate({ expo: { version: "2.1.0", ios: { buildNumber: "4" } } }))
    @fastfile = File.join(@directory, "fastlane", "Fastfile")
    FileUtils.cp(File.expand_path("../Fastfile", __dir__), @fastfile)
    @saved_input = ENV["BUILD_NUMBER"]
    @saved_workspace = ENV["IOS_WORKSPACE"]
    ENV.delete("BUILD_NUMBER")
    ENV["IOS_WORKSPACE"] = "ios/SchulSaniApp.xcworkspace"
    @runner = FastfileRunner.new(@fastfile)
  end

  def teardown
    @saved_input.nil? ? ENV.delete("BUILD_NUMBER") : ENV["BUILD_NUMBER"] = @saved_input
    @saved_workspace.nil? ? ENV.delete("IOS_WORKSPACE") : ENV["IOS_WORKSPACE"] = @saved_workspace
    FileUtils.remove_entry(@directory)
  end

  def app
    JSON.parse(File.read(@app_path))
  end

  def test_missing_input_uses_next_apple_build_and_preserves_version
    @runner.run(:prepare_build_number)
    assert_equal "10", app.dig("expo", "ios", "buildNumber")
    assert_equal "2.1.0", app.dig("expo", "version")
    assert_equal "com.schulsaniapp.app", @runner.calls.fetch(:latest_build)[:app_identifier]
    refute @runner.calls.fetch(:latest_build).key?(:version), "Numbering must include every version train"
    assert_equal 0, @runner.calls.fetch(:latest_build)[:initial_build_number]
  end

  def test_new_app_preserves_a_higher_configured_build
    @runner.latest_build = 0
    @runner.run(:prepare_build_number)
    assert_equal "4", app.dig("expo", "ios", "buildNumber")
  end

  def test_explicit_build_above_apple_is_written
    ENV["BUILD_NUMBER"] = "23"
    @runner.run(:prepare_build_number)
    assert_equal "23", app.dig("expo", "ios", "buildNumber")
  end

  def test_stale_explicit_build_fails_without_changing_app
    ENV["BUILD_NUMBER"] = "9"
    assert_raises(ArgumentError) { @runner.run(:prepare_build_number) }
    assert_equal "4", app.dig("expo", "ios", "buildNumber")
  end

  def test_malformed_input_is_rejected_before_apple_access
    ["0", "-1", "1.2", "01", "1e3", " 23", "23\n", "'; process.exit(0); //", "$(touch injected)"].each do |input|
      ENV["BUILD_NUMBER"] = input
      assert_raises(ArgumentError, input) { @runner.run(:prepare_build_number) }
      assert_empty @runner.calls, input
      assert_equal "4", app.dig("expo", "ios", "buildNumber")
    end
  end

  def test_malformed_apple_number_fails_without_changing_app
    @runner.latest_build = "9.2"
    assert_raises(ArgumentError) { @runner.run(:prepare_build_number) }
    assert_equal "4", app.dig("expo", "ios", "buildNumber")
  end

  def test_beta_exports_an_internal_only_testflight_ipa_and_reuses_derived_data
    @runner.run(:beta)
    signing = @runner.calls.fetch(:update_code_signing_settings)
    assert_equal "ios/SchulSaniApp.xcodeproj", signing.fetch(:path)
    assert_equal "PD68P8HD55", signing.fetch(:team_id)
    assert_equal "iPhone Distribution", signing.fetch(:code_sign_identity)
    assert_equal false, signing.fetch(:use_automatic_signing)
    export = @runner.calls.fetch(:gym)
    assert_equal true, export.fetch(:export_options).fetch(:testFlightInternalTestingOnly)
    assert_equal false, export.fetch(:clean)
    assert_equal "app-store", export.fetch(:export_method)
    assert_equal "CURRENT_PROJECT_VERSION=4 MARKETING_VERSION=2.1.0", export.fetch(:xcargs)
    assert_equal "build/DerivedData", export.fetch(:derived_data_path)
    assert_equal false, @runner.calls.fetch(:pilot).fetch(:distribute_external)
    assert_equal false, @runner.calls.fetch(:pilot).fetch(:skip_waiting_for_build_processing)
    assert_equal ["IT Internal Test"], @runner.calls.fetch(:pilot).fetch(:groups)
  end
end
