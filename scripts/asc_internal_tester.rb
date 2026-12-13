require "json"
require "net/http"
require "uri"
require "jwt"

EMAIL = ENV.fetch("TESTER_EMAIL").strip.downcase
raise "A valid tester email is required" unless EMAIL.match?(/\A[^\s@]+@[^\s@]+\.[^\s@]+\z/)
build_number = ENV.fetch("BUILD_NUMBER")
remove_build_number = ENV.fetch("REMOVE_BUILD_NUMBER", "").strip
raise "A numeric build number is required" unless build_number.match?(/\A\d+\z/)
raise "The old build number must be numeric" unless remove_build_number.empty? || remove_build_number.match?(/\A\d+\z/)
raise "The old and new build numbers must differ" if remove_build_number == build_number

key = OpenSSL::PKey.read(File.read(ENV.fetch("APP_STORE_CONNECT_API_KEY_KEY_FILEPATH")))
token = JWT.encode(
  { iss: ENV.fetch("APP_STORE_CONNECT_API_KEY_ISSUER_ID"),
    iat: Time.now.to_i, exp: Time.now.to_i + 15 * 60,
    aud: "appstoreconnect-v1" },
  key, "ES256", kid: ENV.fetch("APP_STORE_CONNECT_API_KEY_KEY_ID")
)

def request(method, path, token, body = nil)
  uri = URI("https://api.appstoreconnect.apple.com#{path}")
  req = Net::HTTP.const_get(method).new(uri)
  req["Authorization"] = "Bearer #{token}"
  req["Content-Type"] = "application/json"
  req.body = JSON.generate(body) if body
  response = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) { |http| http.request(req) }
  unless response.is_a?(Net::HTTPSuccess)
    errors = JSON.parse(response.body).fetch("errors", []).map { |e| "#{e['code']}: #{e['title']}" }.join(", ") rescue ""
    raise "App Store Connect #{method} #{uri.path} returned #{response.code} #{errors}"
  end
  response.body.to_s.empty? ? {} : JSON.parse(response.body)
end

def get(path, token)
  request("Get", path, token)
end

def post(path, token, body)
  request("Post", path, token, body)
end

def delete(path, token, body)
  request("Delete", path, token, body)
end

def patch(path, token, body)
  request("Patch", path, token, body)
end

app = get("/v1/apps?filter[bundleId]=com.schulsaniapp.app&limit=2", token).fetch("data").first
raise "SchulSaniApp app was not found" unless app
app_id = app.fetch("id")
groups = get("/v1/apps/#{app_id}/betaGroups?limit=200", token).fetch("data")
group = groups.find do |item|
  item.dig("attributes", "name") == "Internal Test" && item.dig("attributes", "isInternalGroup")
end
unless group
  available = groups.map { |item| "#{item.dig('attributes', 'name')} (internal: #{item.dig('attributes', 'isInternalGroup')})" }
  raise "Internal Test group was not found. Available groups: #{available.join(', ')}"
end
group_id = group.fetch("id")

builds = get("/v1/builds?filter[app]=#{app_id}&filter[version]=#{build_number}&limit=10", token).fetch("data")
raise "Build #{build_number} was not found in App Store Connect" if builds.empty?
raise "Build #{build_number} is not ready for testing" unless builds.first.dig("attributes", "processingState") == "VALID" && !builds.first.dig("attributes", "expired")
build_id = builds.first.fetch("id")
group_builds = get("/v1/betaGroups/#{group_id}/relationships/builds?limit=200", token).fetch("data")
unless group_builds.any? { |item| item.fetch("id") == build_id }
  post("/v1/betaGroups/#{group_id}/relationships/builds", token, {
    data: [{ type: "builds", id: build_id }]
  })
  puts "Added build #{build_number} to the internal TestFlight group."
end

unless remove_build_number.empty?
  old_builds = get("/v1/builds?filter[app]=#{app_id}&filter[version]=#{remove_build_number}&limit=10", token).fetch("data")
  old_build_ids = old_builds.map { |item| item.fetch("id") }
  assigned_old_builds = group_builds.select { |item| old_build_ids.include?(item.fetch("id")) }
  unless assigned_old_builds.empty?
    delete("/v1/betaGroups/#{group_id}/relationships/builds", token, {
      data: assigned_old_builds.map { |item| { type: "builds", id: item.fetch("id") } }
    })
    puts "Removed build #{remove_build_number} from the internal TestFlight group."
  end
  old_builds.each do |old_build|
    next if old_build.dig("attributes", "expired")
    patch("/v1/builds/#{old_build.fetch('id')}", token, {
      data: { type: "builds", id: old_build.fetch("id"), attributes: { expired: true } }
    })
    puts "Expired build #{remove_build_number}."
  end
end

users = get("/v1/users?filter[username]=#{URI.encode_www_form_component(EMAIL)}&limit=2", token).fetch("data")
if users.empty?
  invitations = get("/v1/userInvitations?limit=200", token).fetch("data")
  if invitations.any? { |item| item.dig("attributes", "email")&.downcase == EMAIL }
    puts "App Store Connect team invitation is already pending. The tester must accept it before joining the internal group."
    exit
  end
  raise "Tester is not an App Store Connect user and no invitation is pending" unless ENV["ALLOW_TEAM_INVITE"] == "true"

  post("/v1/userInvitations", token, {
    data: {
      type: "userInvitations",
      attributes: {
        email: EMAIL,
        firstName: ENV.fetch("TESTER_FIRST_NAME"),
        lastName: ENV.fetch("TESTER_LAST_NAME"),
        roles: ["MARKETING"],
        allAppsVisible: false,
        provisioningAllowed: false
      },
      relationships: {
        visibleApps: { data: [{ type: "apps", id: app_id }] }
      }
    }
  })
  puts "Sent App Store Connect team invitation with Marketing access limited to SchulSaniApp. The tester must accept it before joining the internal TestFlight group."
  exit
end

testers = get("/v1/betaTesters?filter[email]=#{URI.encode_www_form_component(EMAIL)}&limit=2", token).fetch("data")
if testers.empty?
  post("/v1/betaTesters", token, {
    data: {
      type: "betaTesters",
      attributes: { email: EMAIL },
      relationships: { betaGroups: { data: [{ type: "betaGroups", id: group_id }] } }
    }
  })
  puts "Added the App Store Connect user to the internal TestFlight group for build #{build_number}."
else
  tester_id = testers.first.fetch("id")
  memberships = get("/v1/betaTesters/#{tester_id}/betaGroups?limit=200", token).fetch("data")
  if memberships.any? { |item| item.fetch("id") == group_id }
    puts "Tester is already in the internal TestFlight group."
  else
    post("/v1/betaGroups/#{group_id}/relationships/betaTesters", token, {
      data: [{ type: "betaTesters", id: tester_id }]
    })
    puts "Added the existing tester to the internal TestFlight group for build #{build_number}."
  end
end
