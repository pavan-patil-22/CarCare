export const notFound = (req, res) => {

    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
};


export const errorHandler = (err, req, res, next) => {

    if (res.headersSent) {
        return next(err);
    }

    console.error({
        name: err.name,
        status: err.status || 500
    });

    if (err.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "Request size is too large"
        });
    }

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON data"
        });
    }

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
};