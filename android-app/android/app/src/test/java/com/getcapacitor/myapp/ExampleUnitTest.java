package com.xuzika.app;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class ExampleUnitTest {

    @Test
    public void safeTopUsesTheLargerInset() {
        assertEquals(32, MainActivity.safeTop(24, 32));
        assertEquals(24, MainActivity.safeTop(24, 0));
        assertEquals(0, MainActivity.safeTop(-1, -8));
    }
}
