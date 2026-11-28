function doGet(e) {
    try {
        return dispatchHttpRequest(e || { parameter: {}, pathInfo: "" }, "GET");
    } catch (err) {
        return handleHttpError(err, e, { method: "GET" });
    }
}

function doPost(e) {
    try {
        return dispatchHttpRequest(e, "POST");
    } catch (err) {
        return handleHttpError(err, e, { method: "POST" });
    }
}

function gasNavigate(req) {
    var request = (req && typeof req === "object") ? req : {};
    var method = String(request.method || "GET").toUpperCase();
    var isWriteMethod = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
    var dispatchMethod = isWriteMethod ? "POST" : "GET";
    var routePath = String(request.route || "").trim().replace(/^\/+|\/+$/g, "");
    var params = Object.assign({}, (request.query && typeof request.query === "object") ? request.query : {});

    if (routePath !== "") {
        params.route = routePath;
    }

    var payloadObj = (request.payload && typeof request.payload === "object") ? Object.assign({}, request.payload) : {};
    if (isWriteMethod) {
        if (method !== "POST" && params._method === undefined && payloadObj._method === undefined) {
            params._method = method;
        }
        Object.keys(payloadObj).forEach(function (k) {
            if (params[k] === undefined && payloadObj[k] !== null && typeof payloadObj[k] !== "object") {
                params[k] = payloadObj[k];
            }
        });
    }

    var fakeEvent = {
        parameter: params,
        parameters: {},
        pathInfo: routePath,
        queryString: "",
        headers: Object.assign({ accept: "text/html,application/xhtml+xml" }, request.headers || {}),
        postData: isWriteMethod
            ? { contents: JSON.stringify(payloadObj), type: "application/json" }
            : null
    };

    try {
        var output = dispatchHttpRequest(fakeEvent, dispatchMethod);
        var html = (output && typeof output.getContent === "function")
            ? output.getContent()
            : (typeof output === "string" ? output : JSON.stringify(output));
        var statusCode = (output && typeof output._statusCode === "number") ? output._statusCode : 200;
        var isHtml = (output && typeof output.getMimeType === "function")
            ? String(output.getMimeType()).toUpperCase().indexOf("HTML") !== -1
            : /^\s*(<!DOCTYPE html|<html)/i.test(html);

        return {
            status: true,
            code: statusCode,
            isHtml: isHtml,
            route: routePath,
            query: (request.query && typeof request.query === "object") ? request.query : {},
            html: html
        };
    } catch (err) {
        var errOut = handleHttpError(err, fakeEvent, { route: routePath, method: method });
        var errHtml = (errOut && typeof errOut.getContent === "function")
            ? errOut.getContent()
            : JSON.stringify(errOut);
        var errIsHtml = (errOut && typeof errOut.getMimeType === "function")
            ? String(errOut.getMimeType()).toUpperCase().indexOf("HTML") !== -1
            : /^\s*(<!DOCTYPE html|<html)/i.test(errHtml);

        return {
            status: false,
            code: (err && err.statusCode) || 500,
            isHtml: errIsHtml,
            route: routePath,
            query: {},
            html: errHtml
        };
    }
}
