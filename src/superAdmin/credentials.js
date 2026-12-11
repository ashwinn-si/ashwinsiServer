function normalizedEmail(input) {
    if (typeof input !== "string") return null;
    const email = input.trim().toLowerCase();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ? email : null;
}

function validPassword(input, minimum = 1) {
    return typeof input === "string" && input.length >= minimum && Buffer.byteLength(input, "utf8") <= 72;
}

module.exports = { normalizedEmail, validPassword };
