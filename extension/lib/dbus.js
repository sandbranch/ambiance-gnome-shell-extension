/* Ambiance - the engine's D-Bus interface, shared by both sides.
 *
 * Copyright 2026 David
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */

export const BUS_NAME = 'io.github.sandbranch.Ambiance';
export const OBJECT_PATH = '/io/github/sandbranch/Ambiance';

export const INTERFACE = `
<node>
  <interface name="io.github.sandbranch.Ambiance1">
    <method name="SetVolume">
      <arg name="sound" type="s" direction="in"/>
      <arg name="volume" type="d" direction="in"/>
    </method>
    <method name="SetPlaying">
      <arg name="sound" type="s" direction="in"/>
      <arg name="playing" type="b" direction="in"/>
    </method>
    <method name="Claim"/>
    <method name="Release"/>
    <property name="Playing" type="b" access="readwrite"/>
    <property name="Volume" type="d" access="readwrite"/>
    <!-- id, playing, volume, failed -->
    <property name="Sounds" type="a(sbdb)" access="read"/>
  </interface>
</node>`;
