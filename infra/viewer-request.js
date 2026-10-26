var BASE_PATH = "/";
var LAUNCH_MS = 1792857601000;
var PRELAUNCH = BASE_PATH + "prelaunch/";
var PRELAUNCH_NO_SLASH = PRELAUNCH.slice(0, -1);
var PRELAUNCH_LOCALIZED = /^\/[a-z]{2,3}\/prelaunch(?:\/|$)/;
var PRELAUNCH_DOCUMENT = /^\/(?:[a-z]{2,3}\/)?prelaunch\/(?:index\.html)?$/;
var PRELAUNCH_LOCALIZED_NO_SLASH = /^\/[a-z]{2,3}\/prelaunch$/;

function redirect(location) {
  return {
    statusCode: 302,
    statusDescription: "Found",
    headers: {
      location: { value: location },
      "cache-control": { value: "no-store" },
      "x-robots-tag": { value: "noindex" },
    },
  };
}

function isPrelaunchDocument(uri) {
  return uri === PRELAUNCH_NO_SLASH ||
    PRELAUNCH_DOCUMENT.test(uri) ||
    PRELAUNCH_LOCALIZED_NO_SLASH.test(uri);
}

function prelaunchHome(uri) {
  var match = uri.match(/^\/([a-z]{2,3})\/prelaunch(?:\/|$)/);
  return match ? BASE_PATH + match[1] + "/" : BASE_PATH;
}

function allowedBeforeLaunch(uri) {
  return uri === PRELAUNCH_NO_SLASH ||
    uri.indexOf(PRELAUNCH) === 0 ||
    PRELAUNCH_LOCALIZED.test(uri) ||
    uri.indexOf(BASE_PATH + "assets/") === 0 ||
    uri.indexOf(BASE_PATH + "fonts/") === 0 ||
    uri === BASE_PATH + "favicon.ico";
}

function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var method = request.method;
  var now = Date.now();
  var open = now >= LAUNCH_MS;
  var timePath = PRELAUNCH + "time";
  var robotsPath = BASE_PATH + "robots.txt";

  if (uri === timePath) {
    return {
      statusCode: 204,
      statusDescription: "No Content",
      headers: {
        "x-launch-at": { value: String(LAUNCH_MS) },
        "x-server-time": { value: String(now) },
        "x-launch-open": { value: open ? "1" : "0" },
        "cache-control": { value: "no-store" },
      },
    };
  }

  if (uri === robotsPath && !open) {
    return redirect(PRELAUNCH + "robots.txt");
  }

  if (open) {
    if (isPrelaunchDocument(uri)) return redirect(prelaunchHome(uri));
  } else {
    if (method !== "GET" && method !== "HEAD") {
      return {
        statusCode: 403,
        statusDescription: "Forbidden",
        headers: {
          "cache-control": { value: "no-store" },
        },
      };
    }

    if (uri === PRELAUNCH_NO_SLASH || PRELAUNCH_LOCALIZED_NO_SLASH.test(uri)) {
      return redirect(uri + "/");
    }

    if (!allowedBeforeLaunch(uri)) return redirect(PRELAUNCH);
  }

  if (uri.charAt(uri.length - 1) === "/") {
    request.uri = uri + "index.html";
  } else if (uri.split("/").pop().indexOf(".") === -1) {
    request.uri = uri + "/index.html";
  }

  return request;
}
