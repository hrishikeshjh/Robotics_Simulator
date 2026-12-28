import _hw

class Pin:
    IN = 1
    OUT = 2
    PULL_UP = 3
    def __init__(self, pin, mode=IN, pull=None, value=None):
        self.id = pin
        _hw.drive(0, pin, 3 if mode == 1 and pull == 3 else mode)
        if value is not None:
            self.value(value)

    def value(self, val=None):
        if val is None:
            return _hw.sense(0, self.id)
        _hw.drive(1, self.id, int(bool(val)))

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)

class PWM:
    def __init__(self, pin, freq=1000, duty=0):
        if freq != 1000:
            raise ValueError("Simulated PWM uses 1000 Hz")
        self.pin = pin
        self.duty(duty)

    def duty(self, value):
        _hw.drive(2, self.pin.id, round(value * 255 / 1023))

    def duty_u16(self, value):
        _hw.drive(2, self.pin.id, round(value * 255 / 65535))

    def deinit(self):
        self.duty(0)

class ADC:
    def __init__(self, pin):
        self.id = pin.id if isinstance(pin, Pin) else pin

    def read(self):
        return _hw.sense(1, self.id)

    def read_u16(self):
        return round(self.read() * 65535 / 4095)

async def sleep_ms(ms):
    await _hw.sleep(ms)
